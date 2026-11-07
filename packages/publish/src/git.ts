import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

type Env = Record<string, string | undefined>;

/** Set on every commit this package makes, so its post-commit pass never runs on its own commits. */
export const COMMIT_GUARD = "VIBES_PUBLISH_COMMIT";

export function git(root: string, args: readonly string[], env: Env = process.env): string {
  return execFileSync("git", args, {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

/** The top of the work tree the command runs in. */
export function repoRoot(cwd: string = process.cwd()): string {
  return git(cwd, ["rev-parse", "--show-toplevel"]);
}

/** Like `git`, but undefined instead of a throw when git exits non-zero. */
export function tryGit(root: string, args: readonly string[]): string | undefined {
  const done = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  return done.status === 0 ? done.stdout.trim() : undefined;
}

/** Paths git knows about (tracked), out of these. */
export function tracked(root: string, paths: readonly string[]): string[] {
  if (paths.length === 0) return [];
  return git(root, ["ls-files", "-z", "--", ...paths])
    .split("\0")
    .filter(Boolean);
}

/** Paths with uncommitted changes (staged, unstaged or untracked), out of these. */
export function dirty(root: string, paths: readonly string[]): string[] {
  if (paths.length === 0) return [];
  const args = ["status", "--porcelain", "-z", "--untracked-files=all", "--", ...paths];
  // Not `git()`: its trim would eat the leading space of " M path".
  return execFileSync("git", args, { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((line) => /^.. /.test(line))
    .map((line) => line.slice(3));
}

/**
 * Commit only these paths, as they are in the working tree (deletions included), without
 * pre-commit, leaving whatever else is staged alone. Returns the new short sha.
 */
export function commitOnly(root: string, paths: readonly string[], message: string): string {
  const env: Env = { ...process.env, [COMMIT_GUARD]: "1", VIBES_HOOKS_FORMAT_COMMIT: "1" };
  delete env.GIT_INDEX_FILE;
  // `--only` takes only paths git knows: mark new files as intended, so they can be committed.
  const known = new Set(tracked(root, paths));
  const fresh = paths.filter((p) => !known.has(p) && existsSync(join(root, p)));
  if (fresh.length > 0) git(root, ["add", "--intent-to-add", "--", ...fresh], env);
  const done = spawnSync(
    "git",
    ["commit", "--only", "--no-verify", "-q", "-m", message, "--", ...paths],
    { cwd: root, env, encoding: "utf8" },
  );
  if (done.status !== 0) throw new Error((done.stderr || "git commit failed").trim());
  return git(root, ["rev-parse", "--short", "HEAD"], env);
}
