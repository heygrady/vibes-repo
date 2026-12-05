import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { RefusalError } from "../../errors.ts";
import { rawGit, tryGit } from "../../git.ts";

export interface Change {
  /** The path as it is now (the new name for a rename). */
  readonly path: string;
  /** For a rename or copy: the old path, which the commit must name too. */
  readonly from?: string;
  /** git's two-letter status. */
  readonly status: string;
}

/** Is git partway through a merge, rebase, cherry-pick or revert? Committing then would be wrong. */
export function midOperation(root: string): string | undefined {
  const gitDir = tryGit(root, ["rev-parse", "--absolute-git-dir"]);
  if (!gitDir) return undefined;
  const marks: [string, string][] = [
    ["MERGE_HEAD", "merge"],
    ["rebase-merge", "rebase"],
    ["rebase-apply", "rebase"],
    ["CHERRY_PICK_HEAD", "cherry-pick"],
    ["REVERT_HEAD", "revert"],
  ];
  return marks.find(([f]) => existsSync(join(gitDir, f)))?.[1];
}

export function refuseMidOperation(root: string): void {
  const op = midOperation(root);
  if (op) throw new RefusalError(["mid-merge"], `a ${op} is in progress`);
}

/** Every changed path in the tree: staged, unstaged and untracked (each file, not folders). */
export function changedFiles(root: string): Change[] {
  const out = rawGit(root, ["status", "--porcelain=v1", "-z", "--untracked-files=all"]) ?? "";
  const parts = out.split("\0").filter(Boolean);
  const changes: Change[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    const status = entry.slice(0, 2);
    const path = entry.slice(3);
    if (status.includes("R") || status.includes("C"))
      changes.push({ path, from: parts[++i], status });
    else changes.push({ path, status });
  }
  return changes;
}

export interface IgnoredPath {
  /** The ignored path; a folder ends in `/`. */
  readonly path: string;
  /** git's answer: `<source>:<line>:<pattern>` from `git check-ignore -v`. */
  readonly rule: string;
}

/** Generated folders that are ignored on purpose: never worth a warning. */
const GENERATED = new Set([
  "node_modules",
  "__pycache__",
  "dist",
  "build",
  "coverage",
  ".venv",
  ".turbo",
  ".pytest_cache",
  ".ruff_cache",
  ".mypy_cache",
]);

/**
 * Untracked files and folders under a workspace that an ignore rule hides from every plan and
 * from `git add`: git's own answer (`ls-files -o -i --exclude-standard --directory`, the rule from
 * `check-ignore -v`). Build output and caches are left out. `dirs` are the workspace folders.
 */
export function ignoredInWorkspaces(root: string, dirs: readonly string[]): IgnoredPath[] {
  const out = rawGit(root, ["ls-files", "-z", "-o", "-i", "--exclude-standard", "--directory"]);
  const hidden = (out ?? "")
    .split("\0")
    .filter(Boolean)
    .filter((p) => dirs.some((d) => p.startsWith(`${d}/`)))
    .filter(
      (p) =>
        !p
          .replace(/\/$/, "")
          .split("/")
          .some((s) => GENERATED.has(s)),
    );
  if (hidden.length === 0) return [];
  // Exit 1 means none of them is ignored (`--directory` also names a folder holding ignored files).
  const checked = spawnSync("git", ["check-ignore", "-v", "-z", "--stdin"], {
    cwd: root,
    encoding: "utf8",
    input: hidden.join("\0"),
  });
  const f = checked.status === 0 ? checked.stdout.split("\0") : [];
  const found: IgnoredPath[] = [];
  for (let i = 0; i + 3 < f.length; i += 4)
    found.push({ path: f[i + 3]!, rule: `${f[i]}:${f[i + 1]}:${f[i + 2]}` });
  return found;
}
