import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { keptPath, renderChangeset, type Changeset } from "./changesets.ts";
import type { Commit } from "./commits.ts";
import { commitsSince, lastBump, type Base } from "./history.ts";
import type { Versioned } from "./packages.ts";
import { bumpOf, effectiveBump, highest, type Bump } from "./policy.ts";

/** What a package's commits since its last bump ask for. */
export interface Pending {
  readonly pkg: Versioned;
  readonly base: Base;
  /** The commits that bump, newest first. */
  readonly commits: readonly Commit[];
  /** Already adjusted for 0.x (policy.ts, effectiveBump). */
  readonly bump: Bump;
}

export function pendingFor(root: string, pkg: Versioned): Pending | undefined {
  const base = lastBump(root, pkg);
  const content = pkg.content === true;
  const commits = commitsSince(root, pkg, base).filter((c) => bumpOf(c, content));
  const bump = highest(commits.map((c) => bumpOf(c, content)));
  if (!bump) return undefined;
  return { pkg, base, commits, bump: effectiveBump(pkg.version, bump) };
}

/** One line per commit: `- feat(block-store): add x (a1b2c3d)`; the CHANGELOG groups them. */
export function commitLine(commit: Commit): string {
  const footer = commit.breaking && !commit.header.includes("!:") ? " (BREAKING CHANGE)" : "";
  return `- ${commit.header}${footer} (${commit.sha.slice(0, 7)})`;
}

/** The kept changeset for a package, computed from git (nothing is read from the file). */
export function keptChangeset(p: Pending): Changeset {
  const summary = [
    `Commits to ${p.pkg.dir} since ${p.base.label}, kept by vibes-publish:`,
    "",
    ...p.commits.map(commitLine),
  ].join("\n");
  return { path: keptPath(p.pkg), releases: new Map([[p.pkg.name, p.bump]]), summary };
}

/**
 * Bring the kept changeset files of these packages up to date with their commits: write the
 * ones with bumping commits, remove the ones without. Returns the paths that changed.
 */
export function syncChangesets(root: string, packages: readonly Versioned[]): string[] {
  const changed: string[] = [];
  for (const pkg of packages) {
    const path = keptPath(pkg);
    const full = join(root, path);
    const pending = pendingFor(root, pkg);
    const was = existsSync(full) ? readFileSync(full, "utf8") : undefined;
    if (!pending) {
      if (was === undefined) continue;
      rmSync(full);
      changed.push(path);
      continue;
    }
    const kept = keptChangeset(pending);
    const text = renderChangeset(kept.releases, kept.summary);
    if (text === was) continue;
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
    changed.push(path);
  }
  return changed;
}
