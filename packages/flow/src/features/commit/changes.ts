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
