import { deleteMergedBranch } from "@heygrady/publish";
import { git } from "../../git.ts";
import { appendLine, ceremonyDoneLine } from "../ceremony/log.ts";

export interface LandResult {
  readonly branch: string;
  readonly pr: number;
  readonly mergeCommit: string;
  /** The log file the done line went into; it is uncommitted on main. */
  readonly logFile: string;
}

export interface LandOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
  readonly now?: Date;
  /** Added to the done line after the PR and merge commit (`vibes-flow land`: the version PR). */
  readonly detail?: string;
}

/**
 * The local half of a merged PR (the finish of `vibes-flow land`, and of `finish` on a PR merged
 * elsewhere): switch to `main` and pull it fast-forward, delete the branch locally (and on origin
 * if GitHub left it), verify, prune, then the `RELEASE CEREMONY done` line. Nothing here merges.
 */
export function land(
  root: string,
  branch: string,
  pr: { readonly number: number; readonly mergeCommit?: string },
  o: LandOptions = {},
): LandResult {
  const say = o.say ?? (() => {});
  git(root, ["fetch", "-q", "origin"]);
  git(root, ["switch", "-q", "main"]);
  git(root, ["pull", "-q", "--ff-only", "origin", "main"]);
  const mergeCommit = pr.mergeCommit ?? git(root, ["rev-parse", "HEAD"]);
  say(`pull: PR #${pr.number} merged at ${mergeCommit.slice(0, 7)}; main pulled`);
  deleteMergedBranch(root, branch, { vars: o.env });
  say(`clean-up: ${branch} deleted locally and on origin (verified), remotes pruned`);
  const logFile = appendLine(
    root,
    ceremonyDoneLine(
      branch,
      `PR #${pr.number}, merge commit ${mergeCommit.slice(0, 7)}${o.detail ? `; ${o.detail}` : ""}`,
    ),
    o.now,
  );
  say("log: RELEASE CEREMONY done written to today's log on main, uncommitted");
  return { branch, pr: pr.number, mergeCommit, logFile };
}
