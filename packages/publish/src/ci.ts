import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { brandSteps } from "./brand-release.ts";
import { type CiPlan, decideCi, VERSION_BRANCH } from "./ci-facts.ts";
import { planAppDeploys, runAppDeploys } from "./deploy.ts";
import { git, tryGit } from "./git.ts";
import { findPackages } from "./packages.ts";
import { versioning } from "./opt-in.ts";
import { publishInvocation } from "./publish-registry.ts";
import { type Gate, releaseFacts } from "./release-facts.ts";
import { releaseJob } from "./releases.ts";
import { type Untagged, untaggedVersions } from "./tags.ts";
import { verifyPackages } from "./verify.ts";
import { applyVersions, describePlan, planVersions } from "./version.ts";

export interface CiOptions {
  /** The environment (`GITHUB_EVENT_NAME`, `GH_TOKEN`, PATH for `gh`); default `process.env`. */
  readonly vars?: Readonly<Record<string, string | undefined>>;
  /** Each line as it happens; the lines are also returned. */
  readonly say?: (line: string) => void;
  /** Say what it would do and touch nothing. */
  readonly dryRun?: boolean;
  /** Let `yarn` write to the terminal; default captured. */
  readonly stream?: boolean;
  /** Verify packed artifacts after `yarn build` and before publishing (default true). */
  readonly verify?: boolean;
}

type Vars = Readonly<Record<string, string | undefined>>;

function exec(root: string, vars: Vars, bin: string, args: string[], live = false): string {
  const done = spawnSync(bin, args, {
    cwd: root,
    env: { ...vars },
    encoding: "utf8",
    stdio: live ? "inherit" : "pipe",
  });
  if (done.error) throw new Error(`${bin} ${args[0]}: ${done.error.message}`);
  if (done.status !== 0) {
    const why = (done.stderr || done.stdout || "").trim();
    throw new Error(`${bin} ${args.join(" ")} failed${why ? `: ${why}` : ""}`);
  }
  return (done.stdout ?? "").trim();
}

/** The open version PR's number, from `gh pr list --head <VERSION_BRANCH>`. */
function openVersionPr(root: string, vars: Vars): number | undefined {
  const out = exec(root, vars, "gh", [
    "pr",
    "list",
    "--head",
    VERSION_BRANCH,
    "--state",
    "open",
    "--json",
    "number",
    "--jq",
    ".[0].number",
  ]);
  const n = Number(out);
  return out && Number.isInteger(n) && n > 0 ? n : undefined;
}

const gate = (name: string, g: { run: boolean; reason?: string }, what: string) =>
  g.run ? `${name}: run (${what})` : `${name}: no-op: ${g.reason}`;

/**
 * Where a version is tagged on `main`: the first-parent commit that brought the commit that set
 * it, i.e. the merge commit of the PR that versioned it, whose tree is what merged and what this
 * run publishes (a fix committed on the PR after its version step is in it). A version set by a
 * commit on `main`'s own first-parent line is tagged there.
 */
export function landedAt(root: string, at: string): string {
  const list = (args: string[]) =>
    (tryGit(root, ["rev-list", ...args]) ?? "").split("\n").filter(Boolean);
  const after = new Set(list(["--ancestry-path", `${at}..HEAD`]));
  const oldest = list(["--first-parent", `${at}..HEAD`])
    .filter((c) => after.has(c))
    .at(-1);
  if (oldest === undefined) return at;
  return tryGit(root, ["rev-parse", `${oldest}^1`]) === at ? at : oldest;
}

/**
 * The release workflow's step on `main` (`vibes-publish ci`, GitHub mode), decided by
 * `decideCi`: tag the versions a merged PR brought (the ceremony versions on its PR; each tag on
 * that PR's merge commit, `landedAt`), publish (`yarn build`, `release:destinations`), push the
 * tags, the brands' github steps; then close a version PR left from before. Bumps pending on
 * `main` are left for the next ceremony. Every step says `run (...)` or `no-op: <reason>`. No
 * workflow runs on a tag push, so publishing happens here, in the same job.
 */
export function ci(root: string, o: CiOptions = {}): string[] {
  const lines: string[] = [];
  const say = (line: string) => {
    lines.push(line);
    o.say?.(line);
  };
  const vars = o.vars ?? process.env;
  const facts = releaseFacts(root, undefined, vars);
  const branch = facts.branch === "HEAD" ? (vars.GITHUB_REF_NAME ?? "HEAD") : facts.branch;
  const untagged: Untagged[] = untaggedVersions(root).map((u) => ({
    ...u,
    at: landedAt(root, u.at),
  }));
  for (const w of versioning(root).warnings) say(`warning: ${w}`);
  const versions = planVersions(root);
  const steps = brandSteps(root);
  const decided: CiPlan = decideCi({
    branch,
    ciMode: facts.ciMode,
    github: facts.github,
    registry: facts.registry,
    untagged: untagged.map((u) => u.tag),
    pending: versions.map(describePlan),
    versionPr:
      facts.github.run && facts.ciMode === "pr-version" ? openVersionPr(root, vars) : undefined,
    dispatch: vars.GITHUB_EVENT_NAME === "workflow_dispatch",
  });
  const pub = publishInvocation({
    customScript: facts.customPublishScript,
    provenance: facts.provenance,
  });
  if (o.dryRun) {
    if (facts.ciMode === "auto")
      say(gate("version", decided.version, versions.map(describePlan).join("; ")));
    say(
      gate(
        "tag",
        decided.tag,
        [
          ...untagged.map((u) => u.tag),
          ...(decided.version.run ? versions.map((v) => `${v.pkg.folder}@${v.to}`) : []),
        ].join(", "),
      ),
    );
    say(gate("publish", decided.publish, `${facts.build.run ? "yarn build, " : ""}${pub.label}`));
    say(`version PR: ${describeAction(decided)}`);
    return lines;
  }

  let toTag: Untagged[] = untagged;
  if (decided.version.run) {
    const committed = applyVersions(root, versions, {
      commit: true,
      tag: false,
      combinedCommit: true,
    });
    say(`version: run (${committed.join("; ")})`);
    toTag = untaggedVersions(root).map((u) => ({ ...u, at: landedAt(root, u.at) }));
  } else if (facts.ciMode === "auto") {
    say(gate("version", decided.version, ""));
  }

  const tags = toTag.map((u) => u.tag).join(", ");
  if (decided.tag.run) {
    for (const u of toTag) git(root, ["tag", "-a", u.tag, "-m", u.tag, u.at]);
    say(`tag: run (${toTag.map((u) => `${u.tag} at ${u.at.slice(0, 7)}`).join(", ")})`);
  } else say(gate("tag", decided.tag, ""));
  if (decided.publish.run) {
    if (facts.build.run) {
      exec(root, vars, "yarn", ["build"], o.stream);
      if (o.verify !== false) {
        const verified = verifyPackages(root, { say });
        if (verified.failures.length > 0) {
          throw new Error(
            `packed artifact verification failed (${verified.failures.length}):\n- ${verified.failures.join("\n- ")}`,
          );
        }
      }
    }
    exec(root, vars, "yarn", [...pub.args], o.stream);
    say(`publish: run (${facts.build.run ? "yarn build, " : ""}${pub.label})`);
  } else say(gate("publish", decided.publish, ""));
  if (decided.tag.run) {
    const refs = [
      ...(decided.version.run ? ["HEAD"] : []),
      ...toTag.map((u) => `refs/tags/${u.tag}`),
    ];
    git(root, ["push", "-q", facts.remote, ...refs]);
    say(
      decided.version.run
        ? `push: run (HEAD and ${tags} to ${facts.remote})`
        : `push tags: run (${tags} to ${facts.remote})`,
    );
    steps("github", say);
  } else say("push tags: no-op: nothing was tagged");

  releases(
    root,
    vars,
    facts.github,
    versioning(root).on,
    toTag,
    vars.GITHUB_EVENT_NAME === "workflow_dispatch",
    say,
  );

  if (decided.tag.run || vars.GITHUB_EVENT_NAME === "workflow_dispatch") {
    const scripts =
      (
        JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
          scripts?: Record<string, string>;
        }
      ).scripts ?? {};
    const appPlans = planAppDeploys(vibesConfigOrUndefined(root), scripts);
    if (appPlans.length > 0) runAppDeploys(root, appPlans, { vars, stream: o.stream, say });
  }

  closeVersionPr(
    root,
    vars,
    decided,
    decided.tag.run ? planVersions(root).length : versions.length,
    say,
  );
  return lines;
}

/**
 * A GitHub Release per newly pushed tag, notes from that version's CHANGELOG section, made after
 * the tag push. Idempotent: a tag whose release exists (`gh release view`) is skipped, so a rerun
 * by hand makes none twice, and (by hand only) also makes one a failed run left out, for every
 * package's current tag. Only in GitHub mode with a strategy that versions. `GH_TOKEN` with
 * `contents: write` is enough.
 */
function releases(
  root: string,
  vars: Vars,
  github: Gate,
  versions: boolean,
  untagged: ReturnType<typeof untaggedVersions>,
  dispatch: boolean,
  say: (line: string) => void,
): void {
  if (!github.run) return say(gate("releases", github, ""));
  if (!versions) return say("releases: no-op: publish.strategy does not version");
  const jobs = new Map(untagged.map((u) => [u.tag, releaseJob(root, u.pkg)]));
  if (dispatch)
    for (const pkg of findPackages(root)) {
      const job = pkg.version === "0.0.0" ? undefined : releaseJob(root, pkg);
      if (
        job &&
        !jobs.has(job.tag) &&
        tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${job.tag}`])
      )
        jobs.set(job.tag, job);
    }
  if (jobs.size === 0) return say("releases: no-op: nothing was tagged");
  const made: string[] = [];
  for (const { tag, notes } of jobs.values()) {
    if (releaseExists(root, vars, tag)) continue;
    exec(root, vars, "gh", [
      "release",
      "create",
      tag,
      "--title",
      tag,
      "--verify-tag",
      ...(notes === undefined ? ["--generate-notes"] : ["--notes", notes]),
    ]);
    made.push(tag);
  }
  say(
    made.length > 0
      ? `releases: run (${made.map((t) => `${t} created`).join(", ")})`
      : "releases: no-op: every release exists",
  );
}

function releaseExists(root: string, vars: Vars, tag: string): boolean {
  return (
    spawnSync("gh", ["release", "view", tag], { cwd: root, env: { ...vars }, stdio: "ignore" })
      .status === 0
  );
}

function describeAction(p: CiPlan): string {
  const a = p.versionPr;
  return a.action === "none"
    ? `no-op: ${a.reason}`
    : `run (close #${a.pr}: replaced by versions on the PR)`;
}

/** Close a version PR left open from before: the ceremony versions on its own PR now. */
function closeVersionPr(
  root: string,
  vars: Vars,
  decided: CiPlan,
  pending: number,
  say: (line: string) => void,
): void {
  const a = decided.versionPr;
  // Counted again after tagging: a fix committed on the PR after its version step is in the tag.
  if (a.action === "none")
    return say(
      `version PR: no-op: ${pending > 0 ? `${pending} bump(s) pending; the next ceremony versions them on its PR` : "nothing to version"}`,
    );
  exec(root, vars, "gh", [
    "pr",
    "close",
    String(a.pr),
    "--delete-branch",
    "--comment",
    "The ceremony versions on its own PR now (one release run per ceremony); closed by vibes-publish ci. Its bumps ride the next ceremony.",
  ]);
  say(`version PR: run (closed #${a.pr}: the next ceremony versions on its PR)`);
}
