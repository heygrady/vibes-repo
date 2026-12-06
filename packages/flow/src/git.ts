import { spawnSync } from "node:child_process";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { RefusalError } from "./errors.ts";

/**
 * The run's memo of fixed facts (docs/run.md, "The lookup cache"): open while a command runs
 * (`withGitMemo`), undefined outside one, when every lookup goes to git.
 */
let memo: Map<string, string | undefined> | undefined;

/**
 * Run `body` as one run: the fixed facts it reads (`isFixedFact`) are asked of git once and
 * remembered until it returns. Nested runs share the outer run's memo. A run is one command, so
 * the next command (or the next test) asks git again.
 */
export function withGitMemo<T>(body: () => T): T {
  if (memo) return body();
  memo = new Map();
  try {
    return body();
  } finally {
    memo = undefined;
  }
}

/**
 * A lookup no step of a run changes: the work tree's top and its git dirs and paths, a remote's
 * URL, `core.*` config. Flow and publish never add a remote, move a work tree or set `core.*`, so
 * these stay true for the whole run and are never invalidated. Anything a commit, merge, switch,
 * fetch, push or branch delete can change (the branch, a sha, a ref, `branch.*` config, the
 * status of the tree) is not here: it is read fresh, or read once and passed along by the caller.
 */
export function isFixedFact(args: readonly string[]): boolean {
  const [cmd, ...rest] = args;
  if (cmd === "remote") return rest.length === 2 && rest[0] === "get-url";
  if (cmd === "config") return rest.length === 2 && rest[0] === "--get" && /^core\./.test(rest[1]!);
  if (cmd !== "rev-parse") return false;
  const flags = rest.filter((a) => a !== "--path-format=absolute");
  return (
    (flags.length === 1 &&
      ["--show-toplevel", "--git-dir", "--git-common-dir"].includes(flags[0]!)) ||
    (flags.length === 2 && flags[0] === "--git-path")
  );
}

/** Run git in `root`; undefined when it exits non-zero (read-only questions, no throws). */
export function tryGit(root: string, args: readonly string[]): string | undefined {
  const key = memo && isFixedFact(args) ? `${root}\0${args.join("\0")}` : undefined;
  if (key !== undefined && memo!.has(key)) return memo!.get(key);
  const done = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  const out = done.status === 0 ? done.stdout.trim() : undefined;
  if (key !== undefined) memo!.set(key, out);
  return out;
}

/** Run git in `root` and return stdout exactly as printed (no trimming), or undefined on failure. */
export function rawGit(root: string, args: readonly string[]): string | undefined {
  const done = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return done.status === 0 ? done.stdout : undefined;
}

/** What a `git` call may add: variables on top of the environment, and text on stdin. */
export interface GitOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly input?: string;
}

/** Run git in `root` and return its output; throw with git's message when it fails. */
export function git(root: string, args: readonly string[], o: GitOptions = {}): string {
  if (!o.env && o.input === undefined && memo && isFixedFact(args)) {
    const known = tryGit(root, args);
    if (known !== undefined) return known;
  }
  const done = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    ...(o.env ? { env: { ...process.env, ...o.env } } : {}),
    ...(o.input !== undefined ? { input: o.input } : {}),
  });
  if (done.status !== 0)
    throw new Error(`git ${args.join(" ")} failed: ${(done.stderr || done.stdout).trim()}`);
  return done.stdout.trim();
}

/** The top of the work tree containing `cwd`, or undefined outside a repo. */
export function repoRoot(cwd: string): string | undefined {
  return tryGit(cwd, ["rev-parse", "--show-toplevel"]);
}

/** The checked-out branch; undefined when HEAD is detached. */
export function currentBranch(root: string): string | undefined {
  return tryGit(root, ["branch", "--show-current"]) || undefined;
}

/** Files with uncommitted changes (staged, unstaged or untracked). */
export function dirtyCount(root: string): number {
  const out = tryGit(root, ["status", "--porcelain"]);
  return out ? out.split("\n").filter(Boolean).length : 0;
}

/** Commits on HEAD that no remote-tracking branch has: what a push would send (0 when local-only). */
export function unpushedCount(root: string): number {
  if (localOnly(root)) return 0;
  return Number(tryGit(root, ["rev-list", "--count", "HEAD", "--not", "--remotes"]) ?? 0);
}

/** Does the branch have an upstream to push to? */
export function hasUpstream(root: string): boolean {
  return tryGit(root, ["rev-parse", "--abbrev-ref", "@{u}"]) !== undefined;
}

/** Commits on HEAD that `main` (`mainRef`) lacks; undefined when there is no such ref. */
export function aheadOfMain(root: string): number | undefined {
  const n = tryGit(root, ["rev-list", "--count", `${mainRef(root)}..HEAD`]);
  return n === undefined ? undefined : Number(n);
}

/**
 * Is `root` a linked worktree (`git worktree add`), not the main tree? Its git dir then differs
 * from the repo's common git dir. Branches are per worktree but tags, remotes and `main` are not:
 * `main` is usually checked out in the main tree, so a linked worktree can never `git switch main`.
 */
export function inLinkedWorktree(root: string): boolean {
  const dir = tryGit(root, ["rev-parse", "--path-format=absolute", "--git-dir"]);
  const common = tryGit(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  return dir !== undefined && common !== undefined && dir !== common;
}

/** Every local tag, for comparing before and after a step that may tag. */
export function localTags(root: string): string[] {
  const out = tryGit(root, ["tag", "--list"]);
  return out ? out.split("\n").filter(Boolean) : [];
}

/** Is HEAD already in `main` (`mainRef`), so a detached HEAD there holds no work? */
export function headInMain(root: string): boolean {
  return tryGit(root, ["merge-base", "--is-ancestor", "HEAD", mainRef(root)]) !== undefined;
}

/** The remote `vibes.json` names (`publish.remote`, default `origin`); may be `none`. */
export function configuredRemote(root: string): string {
  return vibesConfigOrUndefined(root)?.publish.remote ?? "origin";
}

const hasRemote = (root: string, name: string): boolean =>
  tryGit(root, ["remote", "get-url", name]) !== undefined;

/**
 * A **local-only** repo: `publish.remote` is `none`, or the repo is not in GitHub mode
 * (`publish.prs`) and git has no remote by that name. Local-only, `main` is the local branch and
 * every merge is a local one. A GitHub-mode repo is never local-only: its `main` moves only by a
 * merged PR, so a missing remote there is a refusal (`flowRemote`), not a local merge. Never throws.
 */
export function localOnly(root: string): boolean {
  const config = vibesConfigOrUndefined(root);
  const name = config?.publish.remote ?? "origin";
  if (name === "none") return true;
  return config?.publish.prs !== true && !hasRemote(root, name);
}

/**
 * The remote flow fetches from and pushes to, or undefined in a local-only repo (`localOnly`).
 * A GitHub-mode repo whose remote is missing is refused (`no-remote`), naming the fix.
 */
export function flowRemote(root: string): string | undefined {
  if (localOnly(root)) return undefined;
  const name = configuredRemote(root);
  if (!hasRemote(root, name))
    throw new RefusalError(["no-remote"], `git has no remote named ${name}`);
  return name;
}

/** Where `main` is read from: `<remote>/main`, or the local `main` in a local-only repo. Never throws. */
export function mainRef(root: string): string {
  return localOnly(root) ? "main" : `${configuredRemote(root)}/main`;
}
