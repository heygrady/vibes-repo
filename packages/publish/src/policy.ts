import type { Commit } from "./commits.ts";

export type Bump = "major" | "minor" | "patch";

/**
 * The bump policy (docs/policy.md). Types not listed (docs, refactor, test, chore, style, build,
 * ci, and anything else) do not bump: nothing a consumer runs changed. A content package is the
 * exception for `docs` (`CONTENT_KINDS`).
 */
export const BUMP_BY_TYPE: Readonly<Record<string, Bump>> = {
  feat: "minor",
  fix: "patch",
  perf: "patch",
  revert: "patch",
};

/**
 * The package kinds (`"vibes": { "kind": ... }` in package.json) whose product is their content,
 * not code: a `docs` commit there is the product changing, so it bumps a patch (owner,
 * 2026-11-09: "It's confusing otherwise"). The one list; today only the skills package.
 */
export const CONTENT_KINDS: readonly string[] = ["skills"];

export function isContentKind(kind: unknown): boolean {
  return typeof kind === "string" && CONTENT_KINDS.includes(kind);
}

const ORDER: readonly Bump[] = ["patch", "minor", "major"];

/**
 * What one commit asks for: major when breaking, else by type; `docs` is a patch in a content
 * package (`content`); undefined for no bump.
 */
export function bumpOf(commit: Commit, content = false): Bump | undefined {
  if (commit.breaking) return "major";
  return BUMP_BY_TYPE[commit.type] ?? (content && commit.type === "docs" ? "patch" : undefined);
}

export function highest(bumps: readonly (Bump | undefined)[]): Bump | undefined {
  let best: Bump | undefined;
  for (const b of bumps) if (b && (!best || ORDER.indexOf(b) > ORDER.indexOf(best))) best = b;
  return best;
}

/**
 * The bump the commits earn at this version, lerna's way: at 0.x a breaking change is a minor
 * (1.0.0 is a choice, never automatic), and the first release from 0.0.0 is at least 0.1.0.
 */
export function effectiveBump(version: string, bump: Bump): Bump {
  const [major, minor, patch] = parse(version);
  if (major === 0 && bump === "major") return "minor";
  if (major === 0 && minor === 0 && patch === 0 && bump === "patch") return "minor";
  return bump;
}

export function nextVersion(version: string, bump: Bump): string {
  const [major, minor, patch] = parse(version);
  if (bump === "major") return `${major + 1}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function parse(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error(`not a plain x.y.z version: ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}
