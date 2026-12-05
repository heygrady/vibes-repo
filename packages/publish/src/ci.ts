import { spawnSync } from "node:child_process";
import { brandSteps } from "./brand-release.ts";
import { type CiPlan, decideCi, VERSION_BRANCH, VERSION_TITLE, versionPrBody } from "./ci-facts.ts";
import { git, tryGit } from "./git.ts";
import { findPackages } from "./packages.ts";
import { versioning } from "./opt-in.ts";
import { type Gate, MAIN, releaseFacts } from "./release-facts.ts";
import { releaseJob } from "./releases.ts";
import { untaggedVersions } from "./tags.ts";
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
 * The release workflow's step on `main` (`vibes-publish ci`, GitHub mode), decided by
 * `decideCi`: tag the versions a merged version PR brought (on the commits that set them),
 * publish (`yarn build`, `release:destinations`), push the tags, the brands' github steps; then
 * open, update or close the one version PR. Every step says `run (...)` or `no-op: <reason>`.
 * No workflow runs on a tag push, so publishing happens here, in the same job. The git pushes and
 * `gh` use the release App's token (`release.yml`), so the version PR runs CI.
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
  const untagged = untaggedVersions(root);
  for (const w of versioning(root).warnings) say(`warning: ${w}`);
  const versions = planVersions(root);
  const steps = brandSteps(root);
  const decided: CiPlan = decideCi({
    branch,
    github: facts.github,
    registry: facts.registry,
    untagged: untagged.map((u) => u.tag),
    pending: versions.map(describePlan),
    versionPr: facts.github.run ? openVersionPr(root, vars) : undefined,
    dispatch: vars.GITHUB_EVENT_NAME === "workflow_dispatch",
  });
  const tags = untagged.map((u) => u.tag).join(", ");
  if (o.dryRun) {
    say(gate("tag", decided.tag, tags));
    say(gate("publish", decided.publish, "yarn build, release:destinations"));
    say(`version PR: ${describeAction(decided)}`);
    return lines;
  }

  if (decided.tag.run) {
    for (const u of untagged) git(root, ["tag", "-a", u.tag, "-m", u.tag, u.at]);
    say(`tag: run (${untagged.map((u) => `${u.tag} at ${u.at.slice(0, 7)}`).join(", ")})`);
  } else say(gate("tag", decided.tag, ""));
  if (decided.publish.run) {
    if (facts.build.run) exec(root, vars, "yarn", ["build"], o.stream);
    exec(root, vars, "yarn", ["release:destinations"], o.stream);
    say(`publish: run (${facts.build.run ? "yarn build, " : ""}release:destinations)`);
  } else say(gate("publish", decided.publish, ""));
  if (decided.tag.run) {
    git(root, ["push", "-q", facts.remote, ...untagged.map((u) => `refs/tags/${u.tag}`)]);
    say(`push tags: run (${tags} to ${facts.remote})`);
    steps("github", say);
  } else say("push tags: no-op: nothing was tagged");

  releases(
    root,
    vars,
    facts.github,
    versioning(root).on,
    untagged,
    vars.GITHUB_EVENT_NAME === "workflow_dispatch",
    say,
  );

  versionPr(root, vars, facts.remote, decided, versions, say);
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
  if (a.action === "none") return `no-op: ${a.reason}`;
  if (a.action === "open") return "run (open it)";
  if (a.action === "update") return `run (update #${a.pr})`;
  return `run (close #${a.pr}: nothing to version)`;
}

/** Rewrite the version branch from `main`, force-push it, then open or edit its PR (or close it). */
function versionPr(
  root: string,
  vars: Vars,
  remote: string,
  decided: CiPlan,
  plan: ReturnType<typeof planVersions>,
  say: (line: string) => void,
): void {
  const a = decided.versionPr;
  if (a.action === "none") return say(`version PR: no-op: ${a.reason}`);
  if (a.action === "close") {
    exec(root, vars, "gh", [
      "pr",
      "close",
      String(a.pr),
      "--delete-branch",
      "--comment",
      "Nothing is pending on main any more; closed by vibes-publish ci.",
    ]);
    return say(`version PR: run (closed #${a.pr}: nothing to version)`);
  }
  git(root, ["switch", "-q", "-C", VERSION_BRANCH]);
  try {
    const made = applyVersions(root, plan, { tag: false });
    git(root, ["push", "-q", "-f", remote, `${VERSION_BRANCH}:${VERSION_BRANCH}`]);
    const body = versionPrBody(plan.map(describePlan));
    if (a.action === "update") {
      exec(root, vars, "gh", [
        "pr",
        "edit",
        String(a.pr),
        "--title",
        VERSION_TITLE,
        "--body",
        body,
      ]);
      say(`version PR: run (updated #${a.pr}: ${made.length} version commit(s))`);
    } else {
      const url = exec(root, vars, "gh", [
        "pr",
        "create",
        "--base",
        MAIN,
        "--head",
        VERSION_BRANCH,
        "--title",
        VERSION_TITLE,
        "--body",
        body,
      ]);
      say(`version PR: run (opened ${url}: ${made.length} version commit(s))`);
    }
  } finally {
    git(root, ["switch", "-q", MAIN]);
  }
}
