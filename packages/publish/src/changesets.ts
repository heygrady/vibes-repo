import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Bump } from "./policy.ts";

/**
 * A hand-written override in the changesets file format (frontmatter bumps, then a summary):
 * which packages bump how, and the note for their CHANGELOGs. vibes-publish owns the folder; the
 * changesets CLI is not used (ADR 0003).
 */
export interface Changeset {
  /** Repo-relative path of its file. */
  readonly path: string;
  /** Package name -> bump, as in the frontmatter. */
  readonly releases: ReadonlyMap<string, Bump>;
  readonly summary: string;
}

/** The one flat folder of override files, for every language. */
export const CHANGESET_DIR = ".changeset";
/**
 * Where the old layout kept uv members' files (so `changeset version` never tripped on them).
 * Still read, for override files on branches made before the switch; `repo-doctor` flags it.
 */
export const LEGACY_PYTHON_DIR = `${CHANGESET_DIR}/python`;

/**
 * The summary the old post-commit hook wrote into a kept changeset. A file that starts with it is
 * a copy of git history, never read for a bump: the version step removes it with the package's
 * version commit. Any other file is a hand-written override, whatever its name.
 */
const KEPT = /^Commits to \S+ since .+, kept by vibes-publish:/;

/** A kept changeset the old post-commit hook wrote (`chore(<folder>): update changeset`). */
export function isKept(c: Changeset): boolean {
  return KEPT.test(c.summary);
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

/** Every changeset file on disk, the flat folder then `python/` (READMEs and dotfiles skipped). */
export function readChangesets(root: string): Changeset[] {
  const found: Changeset[] = [];
  for (const dir of [CHANGESET_DIR, LEGACY_PYTHON_DIR]) {
    if (!existsSync(join(root, dir))) continue;
    for (const file of readdirSync(join(root, dir)).toSorted()) {
      if (file.startsWith(".") || !file.endsWith(".md") || /^readme\.md$/i.test(file)) continue;
      const path = `${dir}/${file}`;
      found.push(parseChangeset(path, readFileSync(join(root, path), "utf8")));
    }
  }
  return found;
}
