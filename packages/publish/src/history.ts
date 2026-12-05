import { parseCommit, type Commit } from "./commits.ts";
import { git, tryGit } from "./git.ts";
import { ecosystemOf } from "./ecosystems/registry.ts";
import type { Versioned } from "./ecosystems/types.ts";
import { versionIn } from "./packages.ts";

/** Where a package's current version was set: what its next version counts commits from. */
export interface Base {
  /** A ref to count from, or undefined to count every commit (no version set yet). */
  readonly ref?: string;
  /** For people: `block-store@0.1.0`, `the version change in a1b2c3d`, `the start`. */
  readonly label: string;
}

export function tagName(pkg: Versioned, version = pkg.version): string {
  return `${pkg.folder}@${version}`;
}

/**
 * The last version bump, the lerna way: the tag `<folder>@<version>` when it exists, else the
 * last commit that changed the manifest's version (not its creation), else the start.
 */
export function lastBump(root: string, pkg: Versioned): Base {
  const tag = tagName(pkg);
  if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
    return { ref: tag, label: tag };
  const set = versionSet(root, pkg);
  if (!set || set.created) return { label: "the start" };
  return { ref: set.sha, label: `the version change in ${set.sha.slice(0, 7)}` };
}

/** The commit that set the current version: its last change, or the manifest's creation. */
export function versionCommit(root: string, pkg: Versioned): string | undefined {
  return versionSet(root, pkg)?.sha;
}

function versionSet(root: string, pkg: Versioned): { sha: string; created: boolean } | undefined {
  const pattern = ecosystemOf(pkg).versionLine;
  // -G also finds commits that only moved the line (a key sort), so compare the values.
  const candidates = git(root, ["log", "--format=%H", `-G${pattern}`, "--", pkg.manifest])
    .split("\n")
    .filter(Boolean);
  for (const sha of candidates) {
    const before = versionAt(root, pkg, `${sha}^`);
    if (before === undefined) return { sha, created: true };
    if (versionAt(root, pkg, sha) !== before) return { sha, created: false };
  }
  return undefined;
}

function versionAt(root: string, pkg: Versioned, rev: string): string | undefined {
  const text = tryGit(root, ["show", `${rev}:${pkg.manifest}`]);
  return text === undefined ? undefined : (versionIn(pkg.kind, text) ?? "");
}

/** Conventional commits touching the package's folder since the base, newest first. */
export function commitsSince(root: string, pkg: Versioned, base: Base): Commit[] {
  const range = base.ref ? `${base.ref}..HEAD` : "HEAD";
  const out = git(root, ["log", "--no-merges", "--format=%H%x1f%B%x1e", range, "--", pkg.dir]);
  return out
    .split("\x1e")
    .map((record) => record.trim())
    .filter(Boolean)
    .flatMap((record) => {
      const [sha = "", message = ""] = record.split("\x1f");
      const commit = parseCommit(sha, message);
      return commit ? [commit] : [];
    });
}
