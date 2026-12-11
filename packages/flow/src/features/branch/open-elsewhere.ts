import { tryGit } from "../../git.ts";
import { branchNameProblem } from "./name.ts";

/**
 * Hot branches already open: every local or `<remote>` `<type>/<slug>` branch that `main` does not
 * contain and that carries its own open commit (trailer `Vibes-Flow: open <branch>`, written by
 * `openBranch`). A branch's BRANCH OPEN line lives on that branch until it lands, so `main`'s log
 * cannot show it; the refs can. Merged branches are ancestors of `main` (the ceremony merges with a
 * merge commit) and drop out; a branch cut by hand, with no open commit, is not counted.
 */
export function openBranchesElsewhere(root: string, main: string, remote?: string): string[] {
  const patterns = ["refs/heads/*/*", ...(remote ? [`refs/remotes/${remote}/*/*`] : [])];
  const refs = tryGit(root, ["for-each-ref", "--format=%(refname:short)", ...patterns]) ?? "";
  const open = new Set<string>();
  for (const ref of refs.split("\n").filter(Boolean)) {
    const name = remote && ref.startsWith(`${remote}/`) ? ref.slice(remote.length + 1) : ref;
    if (branchNameProblem(name) || open.has(name)) continue;
    const trailers = tryGit(root, [
      "log",
      "--format=%(trailers:key=Vibes-Flow,valueonly)",
      `${main}..${ref}`,
    ]);
    if (trailers?.split("\n").some((t) => t.trim() === `open ${name}`)) open.add(name);
  }
  return [...open].sort();
}
