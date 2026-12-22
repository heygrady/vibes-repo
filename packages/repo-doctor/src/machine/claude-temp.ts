/**
 * Claude Code's temp folder, `/private/tmp/claude-<uid>`: which session folders nobody has written
 * to for a week, and what is in them. macOS empties `/tmp` of files untouched for three days every
 * midnight (`tmp_cleaner`), so what is left here is recent, or was read since.
 *
 * Taking a folder is the last resort: only a session folder, idle for a week by its newest write,
 * with no file open, no listed session, and no work in a checkout that exists nowhere else.
 */
import { join } from "node:path";
import type { PruneResult } from "./agy.ts";
import { cutoffOf, type Machine, type Tree } from "./system.ts";

export interface TempFolder {
  readonly path: string;
  readonly bytes: number;
  readonly newest: number;
  readonly repos: Tree["repos"];
  /** Why it stays; nothing when it may go. */
  readonly keep?: string;
}

/** Folders a checkout ignores and its tools make again. Anything else ignored may be a sole copy. */
const REBUILT =
  /(^|\/)(node_modules|\.venv|dist|build|coverage|__pycache__|\.(pytest|ruff|ty|mypy|vite|turbo)_?cache|\.yarn|\.DS_Store|[^/]+\.(pyc|tsbuildinfo|egg-info))\/?$/;

export const claudeTemp = (m: Machine): string => `/private/tmp/claude-${m.uid}`;

/** The session folders (`s/<id>`, `<project>/<session>`), and what else sits at the top. */
export function sessionFolders(m: Machine): { sessions: string[]; other: string[] } {
  const root = claudeTemp(m);
  const sessions: string[] = [];
  const other: string[] = [];
  for (const top of m.list(root)) {
    const path = join(root, top.name);
    if (!top.dir || (top.name !== "s" && !top.name.startsWith("-"))) other.push(path);
    else
      for (const inner of m.list(path)) (inner.dir ? sessions : other).push(join(path, inner.name));
  }
  return { sessions, other };
}

/** Why a checkout in the folder holds something that is nowhere else, if it does. */
function onlyHere(m: Machine, repo: { path: string; worktree: boolean }): string | undefined {
  const git = (...args: string[]) => m.run("git", ["-C", repo.path, ...args]);
  const status = git("status", "--porcelain", "--ignored");
  const unread = `git cannot read ${repo.path}`;
  if (status.status !== 0) return unread;
  const lines = status.out.split("\n").filter(Boolean);
  if (lines.some((l) => !l.startsWith("!! "))) return `uncommitted work in ${repo.path}`;
  const extra = lines.map((l) => l.slice(3)).find((p) => !REBUILT.test(p));
  if (extra) return `ignored files in ${repo.path} may exist nowhere else: ${extra}`;
  // a worktree's branches and stashes live in its repo: only a detached commit goes with it
  const own = repo.worktree
    ? [git("log", "-1", "--format=%h", "HEAD", "--not", "--branches", "--remotes", "--tags")]
    : [
        git("log", "-1", "--format=%h", "HEAD", "--branches", "--not", "--remotes"),
        git("stash", "list"),
      ];
  if (own.some((got) => got.status !== 0)) return unread;
  return own.some((got) => got.out.trim()) ? `commits only in ${repo.path}` : undefined;
}

/** Every session folder with its size, its newest write and why it stays, biggest first. */
export function tempFolders(m: Machine): TempFolder[] {
  const open = m.run("lsof", ["-w", "-n", "-P", "-u", String(m.uid), "-Fn"]).out;
  const listed = m.list(join(m.home, ".claude/sessions")).flatMap(({ name }) => {
    if (!name.endsWith(".json")) return [];
    const text = m.read(join(m.home, ".claude/sessions", name)) ?? "";
    return /"sessionId"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? [];
  });
  return sessionFolders(m)
    .sessions.map((path): TempFolder => {
      const tree = m.tree(path, cutoffOf(m));
      const { bytes, newest, repos } = tree;
      const keep = (): string | undefined => {
        if (open === "") return "cannot list open files";
        if (open.includes(`${path}/`) || open.includes(`${path}\n`)) return "in use";
        if (listed.some((id) => path.endsWith(`/${id}`))) return "a live session";
        if (newest >= cutoffOf(m)) return "written in the last 7 days";
        for (const repo of repos) {
          const why = onlyHere(m, repo);
          if (why) return why;
        }
        return undefined;
      };
      return { path, bytes, newest, repos, keep: keep() };
    })
    .sort((a, b) => b.bytes - a.bytes);
}

const row = (f: TempFolder): string => {
  // sv-SE writes a local date as YYYY-MM-DD
  const when = Number.isFinite(f.newest) ? new Date(f.newest).toLocaleDateString("sv-SE") : "?";
  const repos = f.repos.length > 0 ? ` (${f.repos.length} git checkout(s))` : "";
  return `${(f.bytes / 2 ** 20).toFixed(0).padStart(6)} MiB  ${when}  ${f.path}${repos}`;
};

/** List the folders, and with `apply` take the idle ones. */
export function pruneClaudeTemp(m: Machine, apply: boolean): PruneResult {
  const folders = tempFolders(m);
  const { other } = sessionFolders(m);
  const lines: string[] = [];
  let failed = false;
  for (const f of folders) {
    if (f.keep) {
      // a big one, or one held back by what is in it, is worth a line; the rest is a count
      if (f.bytes >= 2 ** 28 || f.newest < cutoffOf(m)) lines.push(`${row(f)}  kept: ${f.keep}`);
    } else if (!apply) lines.push(`${row(f)}  would delete`);
    else {
      const error = take(m, f);
      if (error) failed = true;
      lines.push(`${row(f)}  ${error ? `kept: ${error}` : "deleted"}`);
    }
  }
  const idle = folders.filter((f) => !f.keep).length;
  const total = folders.reduce((sum, f) => sum + f.bytes, 0) / 2 ** 30;
  lines.push(
    `claude temp: ${folders.length} session folders, ${total.toFixed(1)} GiB, ${idle} idle for 7 days; ` +
      `${other.length} other entries, not session folders, left alone`,
  );
  return { lines, failed };
}

/** Delete one idle folder, its worktrees first through git; why not, when it stays. */
function take(m: Machine, f: TempFolder): string | undefined {
  if (m.tree(f.path, cutoffOf(m)).newest !== f.newest) return "written while this ran";
  for (const { path, worktree } of f.repos) {
    if (!worktree) continue;
    const got = m.run("git", ["-C", path, "worktree", "remove", path]);
    if (got.status !== 0) return `git kept the worktree: ${got.err.trim()}`;
  }
  m.remove(f.path);
  return undefined;
}
