import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { git, tryGit } from "./git.ts";
import { tagName, versionCommit } from "./history.ts";
import { findPackages } from "./packages.ts";

/** Tag every versioned package whose version has no `<folder>@<version>` tag yet. */
export function tagUntagged(root: string): string[] {
  const out: string[] = [];
  for (const pkg of findPackages(root)) {
    if (pkg.version === "0.0.0") continue;
    const tag = tagName(pkg);
    if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`])) continue;
    const at = versionCommit(root, pkg) ?? "HEAD";
    git(root, ["tag", "-a", tag, "-m", tag, at]);
    out.push(`${tag} at ${at.slice(0, 7)}`);
  }
  return out;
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
