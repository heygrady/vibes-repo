import { deleteMergedBranch } from "@heygrady/publish";
import { configuredRemote, git } from "../../git.ts";
import { toMain } from "./to-main.ts";
import { readEvents } from "../ceremony/log.ts";
import { openState } from "../ceremony/state.ts";

export interface LandResult {
  readonly branch: string;
  readonly pr: number;
  readonly mergeCommit: string;
}

export interface LandOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
  readonly now?: Date;
  /** Said after the merge (`vibes-flow land`: the version PR). Never written to the log. */
  readonly detail?: string;
}

/**
 * The local half of a merged PR (the finish of `vibes-flow land`, and of `finish` on a PR merged
 * elsewhere): switch to `main` and pull it fast-forward (a linked worktree goes to a detached `<remote>/main`), delete the branch locally (and on the remote
 * if GitHub left it), verify, prune. Nothing here merges, and nothing is written: the done line
 * came in with the PR (`done-commit.ts`). A PR merged elsewhere has none; `log close` writes it.
 */
export function land(
  root: string,
  branch: string,
  pr: { readonly number: number; readonly mergeCommit?: string },
  o: LandOptions = {},
): LandResult {
  const say = o.say ?? (() => {});
  toMain(root);
  const mergeCommit = pr.mergeCommit ?? git(root, ["rev-parse", "HEAD"]);
  say(
    `pull: PR #${pr.number} merged at ${mergeCommit.slice(0, 7)}${o.detail ? ` (${o.detail})` : ""}; main pulled`,
  );
  const remote = configuredRemote(root);
  deleteMergedBranch(root, branch, { vars: o.env, remote });
  say(`clean-up: ${branch} deleted locally and on ${remote} (verified), remotes pruned`);
  const open = openState(readEvents(root));
  say(
    [...open.branches, ...open.ceremonies].some((e) => e.text === branch)
      ? `log: no done line for ${branch} came in (merged outside the ceremony): \`vibes-flow log close ${branch}\` on the next branch writes it`
      : `log: the done line came in with PR #${pr.number}; main is clean`,
  );
  return { branch, pr: pr.number, mergeCommit };
}
