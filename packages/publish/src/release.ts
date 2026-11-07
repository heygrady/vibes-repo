import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { git, tryGit } from "./git.ts";
import { tagName, versionCommit } from "./history.ts";
import { findPackages } from "./packages.ts";

export interface ReleaseOptions {
  /** Push the branch and its tags: only for repos that integrate with a remote. */
  readonly push?: boolean;
  readonly remote?: string;
}

/**
 * The options for a run: push when `--push` (or `--no-push`) says so, else when vibes.json's
 * `publish.push` does (the repo's backup decision lives there), to its `publish.remote`.
 */
export function releaseOptions(root: string, push?: boolean): ReleaseOptions {
  const publish = vibesConfigOrUndefined(root)?.publish;
  return { push: push ?? publish?.push ?? false, remote: publish?.remote };
}

/**
 * Make sure every versioned package is where it belongs: tagged `<folder>@<version>` on the
 * commit that set its version, then the repo's own `release:destinations` script if it has one
 * (a registry, an app platform), then, with `push`, the branch and tags to the remote.
 */
export function release(root: string, options: ReleaseOptions = {}): string[] {
  const lines: string[] = [];
  for (const pkg of findPackages(root)) {
    if (pkg.version === "0.0.0") continue;
    const tag = tagName(pkg);
    if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`])) continue;
    const at = versionCommit(root, pkg) ?? "HEAD";
    git(root, ["tag", "-a", tag, "-m", tag, at]);
    lines.push(`tagged ${tag} at ${at.slice(0, 7)}`);
  }
  const scripts = (
    JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    }
  ).scripts;
  if (scripts?.["release:destinations"]) {
    const done = spawnSync("yarn", ["release:destinations"], { cwd: root, stdio: "inherit" });
    if (done.status !== 0) throw new Error("release:destinations failed");
    lines.push("ran release:destinations");
  }
  if (options.push) {
    git(root, ["push", options.remote ?? "origin", "HEAD", "--follow-tags"]);
    lines.push(`pushed HEAD and tags to ${options.remote ?? "origin"}`);
  }
  if (lines.length === 0) lines.push("nothing to release: every version is tagged");
  return lines;
}
