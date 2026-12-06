import { RefusalError } from "../../errors.ts";
import { currentBranch, flowRemote, git, inLinkedWorktree, tryGit } from "../../git.ts";

/**
 * Bring the tree to the new `<remote>/main` after a merge, carrying any uncommitted files across as
 * `vibes-flow branch` does: other sessions' work in a shared tree is normal, not a stop. The main
 * tree moves its `main` to `origin/main` first (a fast-forward fetch, as it is not checked out),
 * then switches once: the only files that differ are what others merged since this branch began,
 * so git refuses only a dirty file main changed too (`carry-conflict`, nothing lost). A linked
 * worktree cannot take `main` (the main tree has it): it goes to a detached `origin/main`, where
 * the next branch is cut (`branch/open.ts`) and where nothing is lost: the merged branch is in it.
 * Local-only (no remote): the same switch to the local `main`, with nothing to fetch or pull.
 */
export function toMain(root: string): void {
  const remote = flowRemote(root);
  const main = remote ? `${remote}/main` : "main";
  // The run's one fetch of the remote; it prunes, so a branch GitHub already deleted is gone here.
  // What follows is local: `main` is brought up to the `<remote>/main` this fetch read.
  if (remote) git(root, ["fetch", "-q", "--prune", remote]);
  if (inLinkedWorktree(root)) return carry(root, ["switch", "-q", "--detach", main]);
  if (currentBranch(root) !== "main") {
    // Fast-forward only; fails harmlessly when local main has diverged: the merge below says why.
    if (remote) tryGit(root, ["fetch", "-q", ".", `refs/remotes/${main}:refs/heads/main`]);
    carry(root, ["switch", "-q", "main"]);
  }
  if (remote) git(root, ["merge", "-q", "--ff-only", main]);
}

/**
 * Local-only, the merge `mergePr` makes on GitHub: switch to `main` carrying uncommitted files
 * (`toMain`), then `git merge --no-ff` the branch, as publish's release does
 * (`Merge branch '<branch>'`). A merge git refuses (a conflict, a dirty file the merge would
 * overwrite) is aborted and the tree goes back to the branch, so the caller can undo its done
 * commit there; nothing is lost. The main tree only: a linked worktree cannot take `main`.
 */
export function mergeLocal(root: string, branch: string): void {
  if (inLinkedWorktree(root))
    throw new RefusalError(
      ["worktree"],
      "local-only: main is checked out in the main tree; finish the branch from there",
    );
  toMain(root);
  try {
    git(root, ["merge", "--no-ff", "-q", "-m", `Merge branch '${branch}'`, branch]);
  } catch (error) {
    tryGit(root, ["merge", "--abort"]);
    carry(root, ["switch", "-q", branch]);
    throw error;
  }
}

/** A switch that names the files git will not carry, as a refusal. */
function carry(root: string, args: readonly string[]): void {
  try {
    git(root, args);
  } catch (error) {
    const why = (error as Error).message;
    if (!/would be overwritten/.test(why)) throw error;
    const files = why
      .split("\n")
      .filter((l) => /^\s+\S/.test(l) && !/^\s*(Please|Aborting)/.test(l))
      .map((l) => l.trim());
    throw new RefusalError(["carry-conflict"], files.join(", "));
  }
}
