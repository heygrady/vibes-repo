import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { git, tryGit } from "./git.ts";
import { tagName, versionCommit } from "./history.ts";
import type { Versioned } from "./ecosystems/types.ts";
import { findPackages } from "./packages.ts";

/** A version with no `<folder>@<version>` tag yet, and the commit that set it. */
export interface Untagged {
  readonly pkg: Versioned;
  readonly tag: string;
  readonly at: string;
}

/** Every versioned package (not 0.0.0) whose version has no tag yet: a release left undone. */
export function untaggedVersions(root: string): Untagged[] {
  return findPackages(root).flatMap((pkg) => {
    if (pkg.version === "0.0.0") return [];
    const tag = tagName(pkg);
    if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`])) return [];
    return [{ pkg, tag, at: versionCommit(root, pkg) ?? git(root, ["rev-parse", "HEAD"]) }];
  });
}

/** Tag every versioned package whose version has no `<folder>@<version>` tag yet. */
export function tagUntagged(root: string): string[] {
  return untaggedVersions(root).map(({ tag, at }) => {
    git(root, ["tag", "-a", tag, "-m", tag, at]);
    return `${tag} at ${at.slice(0, 7)}`;
  });
}

/** A workflow that runs on pushed tags publishes them itself (vibes-repo's publish.yml). */
export function tagsWorkflow(root: string): boolean {
  const dir = join(root, ".github/workflows");
  return readdirSync(dir).some(
    (n) => /\.ya?ml$/.test(n) && /^\s+tags:/m.test(readFileSync(join(dir, n), "utf8")),
  );
}

/** Version tags whose commits rode in the merged PR (HEAD^1..HEAD^2) and are on the remote. */
export function pushedWithPr(root: string): string[] {
  const rode = new Set(
    (tryGit(root, ["rev-list", "HEAD^1..HEAD^2"]) ?? "").split("\n").filter(Boolean),
  );
  if (rode.size === 0) return [];
  return (tryGit(root, ["tag", "--merged", "HEAD", "--list", "*@*"]) ?? "")
    .split("\n")
    .filter((n) => n && rode.has(tryGit(root, ["rev-list", "-n1", n]) ?? ""));
}
