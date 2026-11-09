import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/** One row of a skills package's catalog (its README.md table): a skill and its tier. */
export interface CatalogEntry {
  readonly name: string;
  /** `core` skills are linked into every repo; `optional` ones only when a repo asks. */
  readonly tier: "core" | "optional";
}

/**
 * The catalog of the skills package at `dir`: the rows of its README.md table whose first cell
 * is a backticked skill name and whose second is `core` or `optional`. The README is the one
 * home of the tiers; nothing else records them.
 */
export function readCatalog(dir: string): CatalogEntry[] {
  const path = join(dir, "README.md");
  if (!existsSync(path)) return [];
  const out: CatalogEntry[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\|\s*`([a-z0-9-]+)`\s*\|\s*(core|optional)\s*\|/.exec(line);
    if (m) out.push({ name: m[1]!, tier: m[2] as CatalogEntry["tier"] });
  }
  return out;
}

/** The skill folders in a skills package: every folder but dot folders and node_modules. */
export function skillFolders(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => !f.startsWith(".") && f !== "node_modules")
    .filter((f) => statSync(join(dir, f)).isDirectory())
    .toSorted();
}
