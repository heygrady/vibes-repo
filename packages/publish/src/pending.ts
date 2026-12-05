import type { Commit } from "./commits.ts";
import { commitsSince, lastBump, type Base } from "./history.ts";
import type { Versioned } from "./ecosystems/types.ts";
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
