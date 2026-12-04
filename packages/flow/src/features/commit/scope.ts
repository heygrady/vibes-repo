import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, relative } from "node:path";

/**
 * A scoped commit (`commit --plan --paths <p>` or `--paths-from <file>`): the plan holds only the
 * changed paths the scope names, so an agent committing in a busy tree (a relay committing its
 * worker's paths, a session whose neighbours hold work uncommitted on purpose) leaves every other
 * dirty file alone. A scope entry is a repo-relative path or a folder (everything under it).
 */

/** Is `path` named by the scope: the path itself or inside a listed folder? */
export function inScope(scope: readonly string[], path: string): boolean {
  return scope.some((s) => path === s || path.startsWith(`${s}/`));
}

/** A scope entry as a repo-relative path: no `./`, no trailing `/`, an absolute path under the root made relative. */
function normal(root: string, real: string, entry: string): string | undefined {
  let p = entry.trim();
  if (!p || p.startsWith("#")) return undefined;
  if (isAbsolute(p)) {
    let abs = p;
    try {
      abs = realpathSync(p);
    } catch {
      // a deleted file: compare the path as written
    }
    const rel = [relative(real, abs), relative(root, p)].find((r) => !r.startsWith(".."));
    if (rel === undefined) return undefined; // another repo's path
    p = rel;
  }
  p = p.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  return p || undefined;
}

function sameDir(a: string, b: string): boolean {
  try {
    return realpathSync(a) === realpathSync(b);
  } catch {
    return a === b;
  }
}

/**
 * The scope in a file: a worker's result (`rig_core.worker`'s `result-<n>.json`: this repo's entry
 * of `changed_by_repo`, empty when the worker touched nothing here), a JSON list of paths, or one
 * path per line (`#` lines skipped).
 */
export function scopeFrom(root: string, file: string): string[] {
  const text = readFileSync(file, "utf8");
  const real = realpathSync(root);
  let entries: unknown;
  try {
    entries = JSON.parse(text);
  } catch {
    entries = text.split("\n");
  }
  if (entries && typeof entries === "object" && !Array.isArray(entries)) {
    const byRepo = (entries as { changed_by_repo?: Record<string, unknown> }).changed_by_repo;
    if (!byRepo || typeof byRepo !== "object")
      throw new Error(`${file}: a JSON object without changed_by_repo (a worker result has one)`);
    const mine = Object.entries(byRepo).find(([repo]) => sameDir(repo, real))?.[1];
    entries = Array.isArray(mine) ? mine : [];
  }
  if (!Array.isArray(entries)) throw new Error(`${file}: not a list of paths`);
  return [...new Set(entries.flatMap((e) => normal(root, real, String(e)) ?? []))];
}
