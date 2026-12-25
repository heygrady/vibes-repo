/**
 * A repo's git worktrees, which no asset record covers: agent copies under `.claude/worktrees` and
 * any other. An idle, clean one is removed with `git worktree remove` (never `--force`; its branch
 * stays). An idle one that must stay loses only what rebuilds: `.venv`, `node_modules` and its own
 * uv cache. One that is locked, in use or written in the last two days is left alone.
 */
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { basename, isAbsolute, join, relative } from "node:path";
import { duBytes } from "./check.ts";
import { newestWrite } from "./measure.ts";
import { openPathsOf } from "./open-files.ts";

export interface GitResult {
  readonly status: number;
  readonly out: string;
}

export interface WorktreeOptions {
  /** Remove and trim; false (default) says what would go. */
  readonly apply?: boolean;
  readonly git?: (cwd: string, args: readonly string[]) => GitResult;
  readonly openPaths?: () => string;
  readonly lastWrite?: (abs: string) => number;
  readonly sizeOf?: (abs: string) => number;
  readonly now?: number;
}

export interface Worktree {
  readonly path: string;
  readonly branch?: string;
  readonly bytes: number;
  /** The date of its last commit. */
  readonly lastCommit?: string;
  /** Uncommitted and untracked entries. */
  readonly changes: number;
  readonly locked: boolean;
  readonly open: boolean;
  /** Commits that are on no other branch. */
  readonly onlyHere: number;
  readonly action: "remove" | "trim" | "keep";
  readonly why: string;
  /** The folders a trim takes, from the worktree's root. */
  readonly trim: readonly string[];
  /** What goes: the whole worktree, or the trimmed folders. */
  readonly frees: number;
  readonly done: boolean;
  readonly failed?: string;
}

const IDLE_MS = 2 * 24 * 60 * 60 * 1000;
/** What tools make again. Any other ignored file may be the only copy. */
const REBUILT =
  /(^|\/)(node_modules|\.venv|dist|build|coverage|__pycache__|\.(pytest|ruff|ty|mypy|vite|turbo)_?cache|\.astro|\.yarn|\.DS_Store|[^/]+\.(pyc|tsbuildinfo|egg-info))\/?$/u;
/** Under `.local/` a `build` or `dist` can be real data (ROM build inputs), so it is not assumed. */
const MAYBE_DATA = /(^|\/)(dist|build|coverage)$/u;
const DEPENDENCIES = new Set([".venv", "node_modules"]);

function runGit(cwd: string, args: readonly string[]): GitResult {
  const got = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", maxBuffer: 2 ** 28 });
  return { status: got.status ?? 1, out: got.status === 0 ? got.stdout : (got.stderr ?? "") };
}

interface Listed {
  path: string;
  branch?: string;
  locked: boolean;
  gone: boolean;
}

/** `git worktree list --porcelain`, without the main tree (always first). */
function linked(out: string): Listed[] {
  return out
    .split("\n\n")
    .filter((block) => block.startsWith("worktree "))
    .slice(1)
    .map((block) => {
      const lines = block.split("\n");
      const value = (key: string) =>
        lines.find((l) => l.startsWith(`${key} `))?.slice(key.length + 1);
      return {
        path: value("worktree")!,
        branch: value("branch")?.replace("refs/heads/", ""),
        locked: lines.some((l) => l === "locked" || l.startsWith("locked ")),
        gone: lines.some((l) => l.startsWith("prunable")),
      };
    });
}

/** The repo's own uv cache folder, when its config names one inside the tree. */
function uvCache(tree: string): string | undefined {
  for (const name of ["uv.toml", "pyproject.toml"]) {
    let text;
    try {
      text = readFileSync(join(tree, name), "utf8");
    } catch {
      continue;
    }
    const dir = /^\s*cache-dir\s*=\s*["']([^"']+)["']/mu.exec(text)?.[1];
    if (dir && !isAbsolute(dir) && !dir.startsWith("~") && !dir.split("/").includes(".."))
      return dir.replace(/^\.\//u, "").replace(/\/+$/u, "");
  }
  return undefined;
}

/** The first file under an ignored path that nothing makes again. A link's target stays. */
function irreplaceable(tree: string, rel: string, cache: string | undefined): string | undefined {
  const clean = rel.replace(/\/$/u, "");
  const data = clean.startsWith(".local/") && MAYBE_DATA.test(clean);
  if ((REBUILT.test(clean) && !data) || clean === cache) return undefined;
  const st = lstatSync(join(tree, clean), { throwIfNoEntry: false });
  if (!st || st.isSymbolicLink()) return undefined;
  if (!st.isDirectory()) return clean;
  for (const name of readdirSync(join(tree, clean))) {
    const found = irreplaceable(tree, `${clean}/${name}`, cache);
    if (found) return found;
  }
  return undefined;
}

/** Real folders under an ignored path that are dependencies or the uv cache. */
function rebuildable(tree: string, rel: string, cache: string | undefined): string[] {
  const clean = rel.replace(/\/$/u, "");
  const st = lstatSync(join(tree, clean), { throwIfNoEntry: false });
  if (!st?.isDirectory()) return [];
  if (DEPENDENCIES.has(basename(clean)) || clean === cache) return [clean];
  if (cache?.startsWith(`${clean}/`))
    return existsSync(join(tree, cache)) ? rebuildable(tree, cache, cache) : [];
  return [];
}

export function worktrees(repo: string, options: WorktreeOptions = {}): Worktree[] {
  const git = options.git ?? runGit;
  const sizeOf = options.sizeOf ?? duBytes;
  const lastWrite = options.lastWrite ?? newestWrite;
  const now = options.now ?? Date.now();
  const list = git(repo, ["worktree", "list", "--porcelain"]);
  if (list.status !== 0) return []; // not a git repo
  const found = linked(list.out);
  if (found.length === 0) return [];
  const opened = (options.openPaths ?? openPathsOf)();

  return found.map((tree): Worktree => {
    const base = { path: relative(repo, tree.path) || tree.path, branch: tree.branch };
    const none = { bytes: 0, changes: 0, onlyHere: 0, trim: [], frees: 0, done: false } as const;
    const kept = { ...base, ...none, locked: tree.locked, open: false, action: "keep" } as const;
    if (tree.gone || !existsSync(tree.path))
      return { ...kept, why: "its folder is gone: `git worktree prune` forgets it" };
    const real = realpathSync(tree.path);
    const bytes = sizeOf(real);
    const open = opened.includes(`${real}/`) || opened.includes(`${real}\n`);
    const status = git(real, [
      "status",
      "--porcelain",
      "-z",
      "--ignored",
      "--untracked-files=normal",
    ]);
    const entries = status.out.split("\0").filter(Boolean);
    const changes = entries.filter((e) => /^[ MADRCUT?]{2} /u.test(e)).length;
    const ignored = entries.filter((e) => e.startsWith("!! ")).map((e) => e.slice(3));
    const others = tree.branch
      ? ["rev-list", "--count", `refs/heads/${tree.branch}`, "--not"].concat(
          `--exclude=${tree.branch}`,
          "--branches",
        )
      : ["rev-list", "--count", "HEAD", "--not", "--branches", "--remotes", "--tags"];
    const count = git(real, others);
    const onlyHere = count.status === 0 ? Number(count.out.trim()) : 0;
    const lastCommit = git(real, ["log", "-1", "--format=%cs"]).out.trim() || undefined;
    const seen = { ...kept, bytes, open, changes, onlyHere, lastCommit };

    if (tree.locked) return { ...seen, why: "locked" };
    if (!opened) return { ...seen, why: "cannot list open files" };
    if (open) return { ...seen, why: "a process has a file open in it" };
    if (status.status !== 0 || count.status !== 0) return { ...seen, why: "git cannot read it" };
    if (now - lastWrite(real) < IDLE_MS) return { ...seen, why: "written in the last two days" };

    const cache = uvCache(real);
    const only = ignored.map((p) => irreplaceable(real, p, cache)).find(Boolean);
    const stays =
      changes > 0
        ? `${changes} uncommitted or untracked`
        : only
          ? `ignored files may be nowhere else: ${only}`
          : !tree.branch && onlyHere > 0
            ? "detached, with commits on no branch"
            : undefined;
    const apply = options.apply ?? false;
    if (!stays) {
      const removed = apply ? git(repo, ["worktree", "remove", real]) : undefined;
      const failed = removed && removed.status !== 0 ? removed.out.trim() : undefined;
      const why = "idle and clean";
      const done = removed?.status === 0;
      return { ...seen, action: "remove", why, frees: bytes, done, failed };
    }
    const trim = [...new Set(ignored.flatMap((p) => rebuildable(real, p, cache)))].sort();
    if (trim.length === 0) return { ...seen, why: stays };
    const frees = trim.reduce((sum, p) => sum + sizeOf(join(real, p)), 0);
    if (apply) for (const p of trim) rmSync(join(real, p), { recursive: true, force: true });
    return { ...seen, action: "trim", why: stays, trim, frees, done: apply };
  });
}

const gib = (bytes: number): string => `${(bytes / 2 ** 30).toFixed(2)} GiB`;

/** One line for each worktree, saying what happens to it (`applied`) or would. */
export function worktreeLines(trees: readonly Worktree[], applied: boolean): string[] {
  return trees.map((t) => {
    const what =
      t.action === "keep"
        ? `kept: ${t.why}`
        : t.action === "remove"
          ? `${applied ? "removed" : "would remove"}: ${t.why}`
          : `${applied ? "dropped" : "would drop"} ${t.trim.join(", ")} (${gib(t.frees)}); stays: ${t.why}`;
    const facts = [gib(t.bytes), t.lastCommit && `last commit ${t.lastCommit}`, t.branch]
      .filter(Boolean)
      .join(", ");
    const commits = t.onlyHere > 0 ? `; ${t.onlyHere} commit(s) on no other branch` : "";
    const failed = t.failed ? `; FAILED: ${t.failed}` : "";
    return `worktree ${t.path} (${facts}): ${what}${commits}${failed}`;
  });
}
