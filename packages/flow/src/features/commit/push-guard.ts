import { spawnSync } from "node:child_process";
import { RefusalError } from "../../errors.ts";
import { configuredRemote, currentBranch, localOnly, tryGit } from "../../git.ts";
import { readPr } from "../finish/pr.ts";
import { githubMode } from "../land/mode.ts";

/**
 * The backstop under the ceremony lock, for a race the lock cannot see (a ceremony on another
 * machine, or a plan made before the lock existed): before a commit pass that will push commits
 * anything, refuse when the push would strand the commits off `main`. In GitHub mode that is a
 * push to `main` (it moves only by a merged PR) or to a branch whose PR is merged; anywhere, a
 * branch that tracked a remote branch now gone (the ceremony deleted it).
 */
export function refuseDeadBranch(root: string, env?: NodeJS.ProcessEnv): void {
  const branch = currentBranch(root);
  if (branch === undefined) return;
  const github = githubMode(root);
  if (github && branch === "main")
    throw new RefusalError(
      ["on-main"],
      "a commit pass in GitHub mode never pushes main; nothing was committed",
    );
  // A missing remote is not this guard's business: the push after it names that.
  const remote = localOnly(root) ? undefined : configuredRemote(root);
  if (remote && tryGit(root, ["config", "--get", `branch.${branch}.merge`]) !== undefined) {
    // 2 is "no such ref" (a network failure is 128): only a branch known to be gone refuses.
    const ls = spawnSync("git", ["ls-remote", "--exit-code", "--heads", remote, branch], {
      cwd: root,
      encoding: "utf8",
    });
    if (ls.status === 2)
      throw new RefusalError(["branch-gone"], `${remote}/${branch} no longer exists`);
  }
  if (github && branch !== "main") {
    const pr = readPr(root, branch, env);
    if (pr.state === "merged")
      throw new RefusalError(
        ["branch-gone"],
        `PR #${pr.number ?? "?"} for ${branch} is merged${pr.mergeCommit ? ` at ${pr.mergeCommit.slice(0, 7)}` : ""}`,
      );
  }
}
