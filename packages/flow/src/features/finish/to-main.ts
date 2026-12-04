import { RefusalError } from "../../errors.ts";
import { currentBranch, git, inLinkedWorktree, tryGit } from "../../git.ts";

/**
 * Bring the tree to the new `origin/main` after a merge, carrying any uncommitted files across as
 * `vibes-flow branch` does: other sessions' work in a shared tree is normal, not a stop. The main
 * tree moves its `main` to `origin/main` first (a fast-forward fetch, as it is not checked out),
 * then switches once: the only files that differ are what others merged since this branch began,
 * so git refuses only a dirty file main changed too (`carry-conflict`, nothing lost). A linked
 * worktree cannot take `main` (the main tree has it): it goes to a detached `origin/main`, where
 * the next branch is cut (`branch/open.ts`) and where nothing is lost: the merged branch is in it.
 */
export function toMain(root: string): void {
  git(root, ["fetch", "-q", "origin"]);
  if (inLinkedWorktree(root)) return carry(root, ["switch", "-q", "--detach", "origin/main"]);
  if (currentBranch(root) !== "main") {
    // Fails harmlessly when local main has diverged; the pull below then says why.
    tryGit(root, ["fetch", "-q", "origin", "main:main"]);
    carry(root, ["switch", "-q", "main"]);
  }
  git(root, ["pull", "-q", "--ff-only", "origin", "main"]);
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
