import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";

type Env = Record<string, string | undefined>;

export function git(root: string, args: readonly string[], env: Env = process.env): string {
  return execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
}

/** The top of the work tree the command runs in (hooks and yarn run bins from the repo root). */
export function repoRoot(cwd: string = process.cwd()): string {
  return git(cwd, ["rev-parse", "--show-toplevel"]);
}

/** A path inside the git dir (`.git/<name>`), made absolute; its folder exists. */
export function gitPath(root: string, name: string): string {
  const path = git(root, ["rev-parse", "--git-path", name]);
  const abs = isAbsolute(path) ? path : join(root, path);
  mkdirSync(dirname(abs), { recursive: true });
  return abs;
}

function list(out: string): string[] {
  return out.split("\0").filter(Boolean);
}

/** Files staged for this commit (added, copied, modified, renamed). */
export function stagedFiles(root: string): string[] {
  return list(git(root, ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]));
}

/** Files whose working copy differs from the index. */
export function unstagedFiles(root: string, files: readonly string[]): Set<string> {
  if (files.length === 0) return new Set();
  return new Set(list(git(root, ["diff", "--name-only", "-z", "--", ...files])));
}

/** Files whose working copy differs from HEAD. */
export function changedSinceHead(root: string, files: readonly string[]): string[] {
  if (files.length === 0) return [];
  return list(git(root, ["diff", "--name-only", "-z", "HEAD", "--", ...files]));
}

/**
 * An id for the whole working tree (tracked and untracked, minus ignored files): the tree a
 * `git add -A` would write. Same id, same files, so a gate result can be reused.
 */
export function treeKey(root: string): string {
  const index = process.env.GIT_INDEX_FILE ?? gitPath(root, "index");
  const temp = gitPath(root, "vibes-hooks/key-index");
  if (existsSync(index)) copyFileSync(index, temp);
  const env = { ...process.env, GIT_INDEX_FILE: temp };
  try {
    git(root, ["add", "-A"], env);
    return git(root, ["write-tree"], env);
  } finally {
    rmSync(temp, { force: true });
  }
}

/** Commit only these paths, as they are in the working tree, without running pre-commit. */
export function commitOnly(root: string, files: readonly string[], message: string): string {
  const env: Env = { ...process.env, VIBES_HOOKS_FORMAT_COMMIT: "1" };
  delete env.GIT_INDEX_FILE;
  const done = spawnSync(
    "git",
    ["commit", "--only", "--no-verify", "-q", "-m", message, "--", ...files],
    {
      cwd: root,
      env,
      encoding: "utf8",
    },
  );
  if (done.status !== 0) throw new Error(done.stderr || "git commit failed");
  return git(root, ["rev-parse", "--short", "HEAD"], env);
}
