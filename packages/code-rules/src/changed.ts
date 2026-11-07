import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import type { Violation } from "./violation.ts";
import { MANIFESTS, type Workspace, importsDeclareDeps, workspaceOf } from "./workspaces.ts";

function git(root: string, args: readonly string[]): string[] {
  const out = execFileSync("git", ["-C", root, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return out.split("\n").filter(Boolean);
}

/**
 * Files changed since `ref` (from where the branch left it: the merge-base) plus the working tree
 * and untracked files, relative to `root`. Throws with git's message on a bad ref or no repo.
 */
export function changedFiles(root: string, ref: string): string[] {
  const [base = ref] = git(root, ["merge-base", ref, "HEAD"]);
  const changed = git(root, ["diff", "--name-only", "--relative", base]);
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...changed, ...untracked])].toSorted();
}

/** The files staged for the next commit (what the pre-commit hook sees), relative to `root`. */
export function stagedFiles(root: string): string[] {
  return git(root, ["diff", "--cached", "--name-only", "--relative"]);
}

/** Rules about a workspace as a whole rather than a file: they run in full. */
const REPO_WIDE = new Set(["dependency-direction", "ownership-map"]);

/**
 * Whether a finding concerns the change. A per-file finding: its file, or a folder holding a
 * changed file. A repo-wide one: a changed manifest of its workspace (or the ownership doc; for a
 * workspace whose imports are its dependency list, any of its files). Config findings always do.
 */
export function inChange(
  v: Violation,
  changed: ReadonlySet<string>,
  workspaces: readonly Workspace[],
  ownershipDoc: string,
): boolean {
  if (v.rule === "config") return true;
  if (!REPO_WIDE.has(v.rule))
    return changed.has(v.path) || [...changed].some((c) => c.startsWith(`${v.path}/`));
  if (v.rule === "ownership-map" && changed.has(ownershipDoc)) return true;
  const w = workspaceOf(v.path, workspaces);
  if (!w) return false;
  return [...changed].some(
    (c) =>
      (posix.dirname(c) === w.dir && MANIFESTS.includes(posix.basename(c))) ||
      (importsDeclareDeps(w) && c.startsWith(`${w.dir}/`)),
  );
}
