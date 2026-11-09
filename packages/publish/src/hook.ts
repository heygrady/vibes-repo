import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONFIG, keptPath } from "./changesets.ts";
import { parseCommit } from "./commits.ts";
import { COMMIT_GUARD, commitOnly, git } from "./git.ts";
import { findPackages } from "./packages.ts";
import { pendingFor, syncChangesets } from "./pending.ts";
import { bumpOf } from "./policy.ts";

/**
 * The changeset pass, run by post-commit for the commit just made (`sha`): when it is a commit
 * that bumps (feat, fix, perf, revert, breaking; docs in a content package), bring the kept
 * changeset of each package it bumps up to date and commit it as `chore(<folder>): update
 * changeset`. Anything else returns at once: one `git log` and nothing more.
 */
export function changesetPass(root: string, sha: string): string[] {
  if (process.env[COMMIT_GUARD] || !existsSync(join(root, CONFIG))) return [];
  const commit = parseCommit(sha, git(root, ["log", "-1", "--format=%B", sha]));
  // `docs` may bump a content package, so it reads the touched packages too.
  if (!commit || !bumpOf(commit, true)) return [];
  const files = git(root, ["diff-tree", "--root", "--no-commit-id", "--name-only", "-r", "-z", sha])
    .split("\0")
    .filter(Boolean);
  const touched = findPackages(root).filter(
    (p) => bumpOf(commit, p.content === true) && files.some((f) => f.startsWith(`${p.dir}/`)),
  );
  const lines: string[] = [];
  for (const pkg of touched) {
    const changed = syncChangesets(root, [pkg]);
    if (changed.length === 0) continue;
    const pending = pendingFor(root, pkg);
    const what = pending
      ? `${pkg.name} ${pending.bump} from ${pending.commits.length} commit(s) since ${pending.base.label}`
      : `${pkg.name} has nothing to version`;
    const message = `chore(${pkg.folder}): update changeset\n\n${what}; for ${sha.slice(0, 7)}.\n\nCommitted-by: vibes-publish (post-commit), changeset pass`;
    try {
      const short = commitOnly(root, changed, message);
      lines.push(`${short} chore(${pkg.folder}): update changeset (${keptPath(pkg)})`);
    } catch (error) {
      lines.push(
        `${keptPath(pkg)} written, not committed (${(error as Error).message}); the next commit pass takes it`,
      );
    }
  }
  return lines;
}
