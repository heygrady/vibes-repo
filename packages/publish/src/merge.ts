import { spawnSync } from "node:child_process";
import { git, tryGit } from "./git.ts";
import { MAIN } from "./release-facts.ts";

/** What the merge and clean-up steps need: where `gh` and `git` run and with what environment. */
export interface MergeOptions {
  /** The environment the commands see (PATH for a stub `gh` in tests); default `process.env`. */
  readonly vars?: Readonly<Record<string, string | undefined>>;
  /** The remote that holds the branch and `main`; default `origin`. */
  readonly remote?: string;
}

/**
 * Merge the PR with a merge commit, switch the tree to `main` and pull it fast-forward. `pr` is
 * the PR number or its branch. Returns the merge commit (the new `HEAD` of `main`).
 *
 * There is no way to bypass branch protection or a red check here: the only `gh pr merge` flag
 * is `--merge`, never `--admin` (a test pins that).
 */
export function mergePullRequest(root: string, pr: string | number, o: MergeOptions = {}): string {
  const remote = o.remote ?? "origin";
  const done = spawnSync("gh", ["pr", "merge", String(pr), "--merge"], {
    cwd: root,
    env: { ...(o.vars ?? process.env) },
    encoding: "utf8",
  });
  if (done.error) throw new Error(`gh pr merge: ${done.error.message}`);
  if (done.status !== 0) {
    const why = (done.stderr || done.stdout || "").trim();
    throw new Error(`gh pr merge ${pr} --merge failed${why ? `: ${why}` : ""}`);
  }
  git(root, ["switch", "-q", MAIN]);
  git(root, ["pull", "-q", "--ff-only", remote, MAIN]);
  return git(root, ["rev-parse", "HEAD"]);
}

/** Is the branch on the remote? Asks the remote itself, so a stale tracking ref cannot answer. */
export function onRemote(root: string, branch: string, remote = "origin"): boolean {
  const out = tryGit(root, ["ls-remote", "--heads", remote, branch]);
  if (out === undefined) throw new Error(`cannot reach ${remote} to check ${branch}`);
  return out !== "";
}

/**
 * Delete a merged branch locally (`git branch -d`: the merge is already in `main`) and on the
 * remote, check with `git ls-remote --heads` that the remote no longer has it, and drop its
 * tracking ref. The delete's own push drops `<remote>/<branch>`; when the branch was already gone
 * from the remote (GitHub deleted it on the merge) and its tracking ref is still here, a
 * `fetch --prune` drops it.
 * A branch already gone from one place is fine; one that survives the delete is an error.
 */
export function deleteMergedBranch(root: string, branch: string, o: MergeOptions = {}): void {
  const remote = o.remote ?? "origin";
  if (tryGit(root, ["rev-parse", "-q", "--verify", `refs/heads/${branch}`]))
    git(root, ["branch", "-q", "-d", branch]);
  const pushed = onRemote(root, branch, remote);
  if (pushed) git(root, ["push", "-q", remote, "--delete", branch]);
  if (onRemote(root, branch, remote))
    throw new Error(`${branch} is still on ${remote} after the delete`);
  if (!pushed && tryGit(root, ["rev-parse", "-q", "--verify", `refs/remotes/${remote}/${branch}`]))
    git(root, ["fetch", "-q", "--prune", remote]);
}
