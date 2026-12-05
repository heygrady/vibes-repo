import { spawnSync } from "node:child_process";
import { configuredRemote, tryGit } from "../../git.ts";
import type { LogEvent } from "../ceremony/log.ts";

export interface StaleBranch {
  readonly branch: string;
  /** The merged PR that explains why the branch is gone. */
  readonly pr: number;
  readonly fix: string;
}

/** Is there a remote-tracking ref for the branch? Local refs only, so status stays quick. */
function onRemote(root: string, branch: string): boolean {
  const ref = `refs/remotes/${configuredRemote(root)}/${branch}`;
  return tryGit(root, ["rev-parse", "-q", "--verify", ref]) !== undefined;
}

/** The newest merged PR for a branch name, through `gh pr list`; undefined for none or no answer. */
function mergedPr(root: string, branch: string, env: NodeJS.ProcessEnv): number | undefined {
  const done = spawnSync(
    "gh",
    ["pr", "list", "--head", branch, "--state", "merged", "--json", "number", "--limit", "1"],
    { cwd: root, encoding: "utf8", env },
  );
  if (done.status !== 0) return undefined;
  try {
    return (JSON.parse(done.stdout) as { number: number }[])[0]?.number;
  } catch {
    return undefined;
  }
}

/**
 * Open BRANCH OPEN lines whose branch is gone from the remote and has a merged PR: the branch merged
 * but nobody wrote the done line. The current branch is never stale.
 */
export function staleBranches(
  root: string,
  open: readonly LogEvent[],
  current: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): StaleBranch[] {
  const out: StaleBranch[] = [];
  for (const { text: branch } of open) {
    if (branch === current || onRemote(root, branch)) continue;
    const pr = mergedPr(root, branch, env);
    if (pr !== undefined) out.push({ branch, pr, fix: `vibes-flow log close ${branch}` });
  }
  return out;
}
