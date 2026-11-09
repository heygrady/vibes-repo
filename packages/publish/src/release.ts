import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { git, tryGit } from "./git.ts";
import { tagName, versionCommit } from "./history.ts";
import { deleteMergedBranch, mergePullRequest } from "./merge.ts";
import { linksToOtherRepos } from "./links-guard.ts";
import { findPackages } from "./packages.ts";
import { MAIN, type ReleaseFacts, releaseFacts } from "./release-facts.ts";

export interface ReleaseOptions {
  /** `--push` or `--no-push`: overrides vibes.json `publish.push` for one run. */
  readonly push?: boolean;
  /** The environment the commands see (CI detection, PATH for `gh`); default `process.env`. */
  readonly vars?: Readonly<Record<string, string | undefined>>;
  /** Each line as it happens (the CLI prints them); the lines are also returned. */
  readonly say?: (line: string) => void;
  /** Let `gh ... --watch` and `yarn` write to the terminal; default captured. */
  readonly stream?: boolean;
  /** Waiting for CI: how often to look for the pushed commit's runs, and how many times. */
  readonly pollSeconds?: number;
  readonly polls?: number;
}

type Say = (line: string) => void;

function spawn(root: string, o: ReleaseOptions, bin: string, args: string[], live: boolean) {
  const done = spawnSync(bin, args, {
    cwd: root,
    env: { ...(o.vars ?? process.env) },
    encoding: "utf8",
    stdio: live && o.stream ? "inherit" : "pipe",
  });
  if (done.error) throw new Error(`${bin} ${args[0]}: ${done.error.message}`);
  return done;
}

/** Run a command at the root; throw with its output when it fails. Returns stdout. */
function exec(root: string, o: ReleaseOptions, bin: string, args: string[], live = false) {
  const done = spawn(root, o, bin, args, live);
  if (done.status !== 0) {
    const why = (done.stderr || done.stdout || "").trim();
    throw new Error(`${bin} ${args.join(" ")} failed${why ? `: ${why}` : ""}`);
  }
  return (done.stdout ?? "").trim();
}

/** Tag every versioned package whose version has no `<folder>@<version>` tag yet. */
function tagUntagged(root: string): string[] {
  const out: string[] = [];
  for (const pkg of findPackages(root)) {
    if (pkg.version === "0.0.0") continue;
    const tag = tagName(pkg);
    if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`])) continue;
    const at = versionCommit(root, pkg) ?? "HEAD";
    git(root, ["tag", "-a", tag, "-m", tag, at]);
    out.push(`${tag} at ${at.slice(0, 7)}`);
  }
  return out;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

function finish(root: string, merged: string | undefined, say: Say): void {
  if (merged) git(root, ["branch", "-q", "-d", merged]);
  say(merged ? `  finish: run (deleted ${merged})` : "  finish: no-op: no local branch to finish");
}

/**
 * The local stage: always runs. Fully committed (or refuse), the build precheck, the branch
 * merged into main (unless it goes through a PR), tags; with no GitHub stage, the branch is
 * finished here. Returns the merged branch the GitHub stage finishes, if any.
 */
function localStage(root: string, f: ReleaseFacts, o: ReleaseOptions, say: Say) {
  say("local: run");
  if (git(root, ["status", "--porcelain"]) !== "")
    throw new Error("the tree is not fully committed: commit everything first (publish skill)");
  say("  committed: run (clean tree)");
  if (f.build.run) {
    exec(root, o, "yarn", ["build"], true);
    say("  build: run (yarn build)");
  } else say(`  build: no-op: ${f.build.reason}`);
  let merged: string | undefined;
  if (f.branch === MAIN) say(`  branch: no-op: on ${MAIN}`);
  else if (f.viaPr) {
    const links = linksToOtherRepos(root);
    if (links.length > 0)
      throw new Error(
        `main never holds a link to another repo; pin first (repo-doctor pin, cross-repo skill):\n  ${links.join("\n  ")}`,
      );
    say(`  branch: no-op: ${f.branch} goes through its PR (github)`);
  } else {
    git(root, ["switch", "-q", MAIN]);
    git(root, ["merge", "--no-ff", "-q", "-m", `Merge branch '${f.branch}'`, f.branch]);
    merged = f.branch;
    say(`  branch: run (merged ${f.branch} into ${MAIN})`);
  }
  if (f.viaPr) say("  tags: no-op: tagged on main after the PR merges (github)");
  else {
    const tagged = tagUntagged(root);
    say(
      tagged.length > 0
        ? `  tags: run (tagged ${tagged.join(", ")})`
        : "  tags: no-op: every version is tagged",
    );
  }
  if (f.github.run) return merged;
  finish(root, merged, say);
  return undefined;
}

/** Wait for every workflow run on `sha`: poll for them to appear, then `gh run watch`. */
function waitForRuns(root: string, f: ReleaseFacts, o: ReleaseOptions, sha: string, say: Say) {
  if (f.inCi) return say("  ci: no-op: running in CI");
  if (!f.workflows) return say("  ci: no-op: no .github/workflows");
  const list = ["run", "list", "--commit", sha, "--json", "databaseId", "--jq", ".[].databaseId"];
  let ids: string[] = [];
  for (let i = 0; i < (o.polls ?? 12) && ids.length === 0; i++) {
    if (i > 0) sleep(o.pollSeconds ?? 5);
    ids = exec(root, o, "gh", list).split("\n").filter(Boolean);
  }
  if (ids.length === 0) return say(`  ci: no-op: no workflow run for ${sha.slice(0, 7)}`);
  for (const id of ids) exec(root, o, "gh", ["run", "watch", id, "--exit-status"], true);
  say(`  ci: run (watched ${ids.length} run(s), green)`);
}

/** The GitHub stage from a branch in a PR repo: push, PR, CI, merge, resync, finish. */
function prPath(root: string, f: ReleaseFacts, o: ReleaseOptions, say: Say): void {
  git(root, ["push", "-q", "-u", f.remote, f.branch]);
  say(`  push: run (${f.branch} to ${f.remote})`);
  const open = spawn(root, o, "gh", ["pr", "view", f.branch, "--json", "number"], false);
  const number = open.status === 0 ? /"number":\s*(\d+)/.exec(open.stdout)?.[1] : undefined;
  if (number) say(`  pr: run (reused #${number})`);
  else {
    const url = exec(root, o, "gh", ["pr", "create", "--fill", "--head", f.branch]);
    say(`  pr: run (opened ${url})`);
  }
  if (f.workflows) {
    // Right after a push GitHub has not registered the checks yet ("no checks reported").
    for (let i = 0; i < (o.polls ?? 12); i++) {
      const seen = spawn(root, o, "gh", ["pr", "checks", f.branch], false);
      if (!/no checks reported/.test(`${seen.stdout}${seen.stderr}`)) break;
      sleep(o.pollSeconds ?? 5);
    }
    exec(root, o, "gh", ["pr", "checks", f.branch, "--watch", "--interval", "15"], true);
    say("  ci: run (checks green)");
  } else say("  ci: no-op: no .github/workflows");
  mergePullRequest(root, f.branch, { vars: o.vars, remote: f.remote });
  say("  merge: run (merge commit)");
  say(`  resync: run (${MAIN} pulled from ${f.remote})`);
  deleteMergedBranch(root, f.branch, { vars: o.vars, remote: f.remote });
  say(`  finish: run (deleted ${f.branch})`);
  releaseMerged(root, f, o, say);
}

/** A workflow that runs on pushed tags publishes them itself (vibes-repo's publish.yml). */
function tagsWorkflow(root: string): boolean {
  const dir = join(root, ".github/workflows");
  return readdirSync(dir).some(
    (n) => /\.ya?ml$/.test(n) && /^\s+tags:/m.test(readFileSync(join(dir, n), "utf8")),
  );
}

/** Version tags whose commits rode in the merged PR (HEAD^1..HEAD^2) and are on the remote. */
function pushedWithPr(root: string): string[] {
  const rode = new Set(
    (tryGit(root, ["rev-list", "HEAD^1..HEAD^2"]) ?? "").split("\n").filter(Boolean),
  );
  if (rode.size === 0) return [];
  return (tryGit(root, ["tag", "--merged", "HEAD", "--list", "*@*"]) ?? "")
    .split("\n")
    .filter((n) => n && rode.has(tryGit(root, ["rev-list", "-n1", n]) ?? ""));
}

/**
 * After the merge, on main: the version commits that rode in the PR (`vibes-publish version` on
 * the branch, before the ceremony's push) get their tags, the tags are pushed, and the registry
 * step runs unless CI publishes pushed tags. Nothing to tag means every step is a no-op.
 */
function releaseMerged(root: string, f: ReleaseFacts, o: ReleaseOptions, say: Say): void {
  const tagged = tagUntagged(root);
  // `version` on the branch already made the tags; they are local until pushed.
  const remote = new Set(
    (tryGit(root, ["ls-remote", "--tags", f.remote]) ?? "")
      .split("\n")
      .map((l) => l.split("\trefs/tags/")[1]?.replace(/\^\{\}$/, ""))
      .filter(Boolean),
  );
  const names = (tryGit(root, ["tag", "--merged", "HEAD", "--list", "*@*"]) ?? "")
    .split("\n")
    .filter((n) => n && !remote.has(n));
  if (names.length === 0) {
    const early = pushedWithPr(root);
    if (early.length === 0) {
      say("  tags: no-op: no version commit came with the PR");
      say("  registry: no-op: nothing was tagged");
      return;
    }
    // The ceremony versioned on the branch and pushed with --follow-tags before the PR.
    say(`  tags: no-op: already pushed before the PR (${early.join(", ")})`);
    if (!f.registry.run) say(`  registry: no-op: ${f.registry.reason}`);
    else if (f.workflows && tagsWorkflow(root))
      say("  registry: no-op: CI publishes on the tag push");
    else {
      exec(root, o, "yarn", ["release:destinations"], true);
      say("  registry: run (release:destinations)");
    }
    return;
  }
  say(
    `  tags: run (${tagged.length > 0 ? `tagged ${tagged.join(", ")}; ` : ""}${names.join(", ")})`,
  );
  git(root, ["push", "-q", f.remote, ...names.map((n) => `refs/tags/${n}`)]);
  say(`  push tags: run (${names.length} to ${f.remote})`);
  if (!f.registry.run) say(`  registry: no-op: ${f.registry.reason}`);
  else if (f.workflows && tagsWorkflow(root))
    say("  registry: no-op: a workflow publishes the pushed tags (CI)");
  else {
    exec(root, o, "yarn", ["release:destinations"], true);
    say("  registry: run (release:destinations)");
  }
}

/**
 * The tail of a PR ceremony, run on `main` after `vibes-flow finish` merged the PR: tag the
 * version commits that rode in, push those tags and run the registry step (or leave it to a tags
 * workflow). Pushes no branch. With no upstream every step is a no-op, said as such.
 */
export function releaseAfterMerge(root: string, options: ReleaseOptions = {}): string[] {
  const lines: string[] = [];
  const say: Say = (line) => {
    lines.push(line);
    options.say?.(line);
  };
  const facts = releaseFacts(root, options.push, options.vars);
  if (!facts.github.run) say(`github: no-op: ${facts.github.reason}`);
  else releaseMerged(root, facts, { ...options, say }, say);
  return lines;
}

/** The GitHub stage: runs only with an upstream (`facts.github`). */
function githubStage(root: string, f: ReleaseFacts, o: ReleaseOptions, merged?: string): void {
  const say = o.say ?? (() => {});
  if (!f.github.run) return say(`github: no-op: ${f.github.reason}`);
  say(`github: run (upstream ${f.remote})`);
  if (f.viaPr) return prPath(root, f, o, say);
  say("  pr: no-op: no PR (on main, or the repo does not use PRs)");
  git(root, ["push", "-q", f.remote, "HEAD", "--follow-tags"]);
  say(`  push: run (HEAD and tags to ${f.remote})`);
  waitForRuns(root, f, o, git(root, ["rev-parse", "HEAD"]), say);
  if (f.registry.run) {
    exec(root, o, "yarn", ["release:destinations"], true);
    say("  registry: run (release:destinations)");
  } else say(`  registry: no-op: ${f.registry.reason}`);
  if (f.inCi) say("  resync: no-op: running in CI");
  else {
    git(root, ["pull", "-q", "--ff-only", f.remote, MAIN]);
    say(`  resync: run (${MAIN} matches ${f.remote})`);
  }
  finish(root, merged, say);
}

/** The web host stage: CI deploys; it needs GitHub and an app with a host. */
function webHostStage(f: ReleaseFacts, say: Say): void {
  const apps = f.apps.join(", ");
  if (f.apps.length === 0) say("web host: no-op: no app deployment target (vibes.json apps)");
  else if (!f.github.run) say(`web host: no-op: CI deploys, and needs GitHub (${f.github.reason})`);
  else if (!f.workflows) say(`web host: no-op: no .github/workflows deploys ${apps}`);
  else say(`web host: run (CI deploys ${apps}; the github stage waited for it)`);
}

/**
 * Publish's release, as three stages, one per environment (publish skill): **local** (always),
 * **github** (only with an upstream) and **web host** (only with an app deployment target;
 * deployed by CI). Every stage and step says `run` or `no-op: <reason>`, never a silent skip.
 */
export function release(root: string, options: ReleaseOptions = {}): string[] {
  const lines: string[] = [];
  const say: Say = (line) => {
    lines.push(line);
    options.say?.(line);
  };
  const o = { ...options, say };
  const facts = releaseFacts(root, options.push, options.vars);
  const merged = localStage(root, facts, o, say);
  githubStage(root, facts, o, merged);
  webHostStage(facts, say);
  return lines;
}
