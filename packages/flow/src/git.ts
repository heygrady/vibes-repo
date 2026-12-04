import { spawnSync } from "node:child_process";

/** Run git in `root`; undefined when it exits non-zero (read-only questions, no throws). */
export function tryGit(root: string, args: readonly string[]): string | undefined {
  const done = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return done.status === 0 ? done.stdout.trim() : undefined;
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

/** Commits on HEAD that no remote-tracking branch has: what a push would send. */
export function unpushedCount(root: string): number {
  return Number(tryGit(root, ["rev-list", "--count", "HEAD", "--not", "--remotes"]) ?? 0);
}

/** Does the branch have an upstream to push to? */
export function hasUpstream(root: string): boolean {
  return tryGit(root, ["rev-parse", "--abbrev-ref", "@{u}"]) !== undefined;
}

/** Commits on HEAD that `origin/main` lacks; undefined when there is no `origin/main`. */
export function aheadOfMain(root: string): number | undefined {
  const n = tryGit(root, ["rev-list", "--count", "origin/main..HEAD"]);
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

/** Is HEAD already in `origin/main` (so a detached HEAD there holds no work)? */
export function headInOriginMain(root: string): boolean {
  return tryGit(root, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]) !== undefined;
}
