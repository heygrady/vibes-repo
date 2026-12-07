import { RefusalError } from "../../errors.ts";
import { flowRemote, git, tryGit } from "../../git.ts";

/**
 * What `syncBranch` found: `local` (no remote), `same` (the remote has this head: nothing sent,
 * no CI run started), `pushed` (the branch was ahead: one push), `pulled` (the remote was ahead,
 * someone else pushed: the branch fast-forwarded to it).
 */
export type Synced = "local" | "same" | "pushed" | "pulled";

/**
 * Bring the branch and its remote to one head before a CI wait or a merge, so the run waited on
 * is the run for the head that lands. The remote's head is asked (`ls-remote`, not a fetch); an
 * identical head is never pushed again (a push starts a run, and cancels a re-run in progress).
 * Ahead: one push, never forced. Behind (a fix pushed by someone else): fetch and fast-forward.
 * Diverged: `unpushed`, to be pulled by hand. Returns what it did.
 */
export function syncBranch(root: string, branch: string): Synced {
  const remote = flowRemote(root);
  if (!remote) return "local";
  const head = git(root, ["rev-parse", "HEAD"]);
  const theirs = tryGit(root, ["ls-remote", remote, `refs/heads/${branch}`])?.split(/\s/)[0];
  if (theirs === head) return "same";
  const ahead = (base: string, tip: string) =>
    tryGit(root, ["merge-base", "--is-ancestor", base, tip]) !== undefined;
  if (!theirs || ahead(theirs, head)) {
    git(root, ["push", "-q", remote, branch]);
    return "pushed";
  }
  git(root, ["fetch", "-q", remote, `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`]);
  if (ahead(head, theirs)) {
    git(root, ["merge", "-q", "--ff-only", theirs]);
    return "pulled";
  }
  throw new RefusalError(
    ["unpushed"],
    `${branch} and ${remote}/${branch} have diverged: pull (rebase your commits onto theirs), then rerun`,
  );
}
