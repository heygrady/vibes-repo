import { git, inLinkedWorktree } from "../../git.ts";

/**
 * Bring the tree to the new `origin/main` after a merge. The main tree switches to `main` and
 * pulls it fast-forward. A linked worktree cannot: `main` is checked out in the main tree, which
 * is not ours to touch. It goes to a detached `origin/main` instead, where the next branch is cut
 * (`branch/open.ts`) and where nothing is lost: the merged branch is already in it.
 */
export function toMain(root: string): void {
  git(root, ["fetch", "-q", "origin"]);
  if (inLinkedWorktree(root)) {
    git(root, ["switch", "-q", "--detach", "origin/main"]);
    return;
  }
  git(root, ["switch", "-q", "main"]);
  git(root, ["pull", "-q", "--ff-only", "origin", "main"]);
}
