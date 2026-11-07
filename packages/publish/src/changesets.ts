import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Versioned } from "./packages.ts";
import type { Bump } from "./policy.ts";

/** A changeset: which packages bump how, and the summary for their CHANGELOGs. */
export interface Changeset {
  /** Repo-relative path of its file. */
  readonly path: string;
  /** Package name -> bump, as in the frontmatter. */
  readonly releases: ReadonlyMap<string, Bump>;
  readonly summary: string;
}

export const CHANGESET_DIR = ".changeset";
/** The opt-in marker: changesets' own config. */
export const CONFIG = `${CHANGESET_DIR}/config.json`;

/**
 * The file kept for a package: `.changeset/<folder>.md` for node packages (changesets' own
 * tools read it), `.changeset/python/<folder>.md` for uv members (changesets skips folders, so
 * a plain `changeset version` never trips on a name it cannot find).
 */
export function keptPath(pkg: Versioned): string {
  return pkg.kind === "node"
    ? `${CHANGESET_DIR}/${pkg.folder}.md`
    : `${CHANGESET_DIR}/python/${pkg.folder}.md`;
}

export function renderChangeset(releases: ReadonlyMap<string, Bump>, summary: string): string {
  const lines = [...releases].map(([name, bump]) => `"${name}": ${bump}`);
  return `---\n${lines.join("\n")}\n---\n\n${summary.trim()}\n`;
}

export function parseChangeset(path: string, text: string): Changeset {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text.trimStart());
  if (!match) throw new Error(`${path}: no changeset frontmatter`);
  const releases = new Map<string, Bump>();
  for (const line of (match[1] ?? "").split("\n")) {
    const entry = /^\s*["']?([^"']+?)["']?\s*:\s*(major|minor|patch|none)\s*$/.exec(line);
    if (!entry) continue;
    if (entry[2] !== "none") releases.set((entry[1] ?? "").trim(), entry[2] as Bump);
  }
  return { path, releases, summary: (match[2] ?? "").trim() };
}

/** Every changeset file on disk, top level and `python/` (READMEs and dotfiles skipped). */
export function readChangesets(root: string): Changeset[] {
  const found: Changeset[] = [];
  for (const dir of [CHANGESET_DIR, `${CHANGESET_DIR}/python`]) {
    if (!existsSync(join(root, dir))) continue;
    for (const file of readdirSync(join(root, dir)).toSorted()) {
      if (file.startsWith(".") || !file.endsWith(".md") || /^readme\.md$/i.test(file)) continue;
      const path = `${dir}/${file}`;
      found.push(parseChangeset(path, readFileSync(join(root, path), "utf8")));
    }
  }
  return found;
}
