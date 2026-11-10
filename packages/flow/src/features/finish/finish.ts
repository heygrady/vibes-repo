import { deleteMergedBranch, mergePullRequest } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { status } from "../../status.ts";
import { appendLine, ceremonyDoneLine } from "../ceremony/log.ts";
import { land } from "./land.ts";

export interface FinishResult {
  readonly branch: string;
  readonly pr: number;
  readonly mergeCommit: string;
  /** The log file the done line went into; it is uncommitted on main. */
  readonly logFile: string;
}

export interface FinishOptions {
  /** The environment `gh` runs in (a stub on PATH in tests). */
  readonly env?: NodeJS.ProcessEnv;
  /** Each step as it happens. */
  readonly say?: (line: string) => void;
  readonly now?: Date;
}

/**
 * The scripted tail of a ceremony outside GitHub mode: gate, merge, resync, delete the branch
 * (verified), done line. The gate is `status`'s blockers (a green PR, no hold, no hot link, a
 * clean pushed tree), so a refusal here is exactly what `status` already showed. The merge is
 * `--merge` and nothing else. A PR already merged (on GitHub, by hand) is not merged again:
 * finish only lands it locally (`land.ts`).
 */
export function finish(root: string, options: FinishOptions = {}): FinishResult {
  const say = options.say ?? (() => {});
  const report = status(root, { env: options.env });
  const { pr: facts } = report;
  if (facts.state === "merged" && !report.reusedBranch && report.branch && report.dirty === 0)
    return land(
      root,
      report.branch,
      { number: facts.number!, mergeCommit: facts.mergeCommit },
      options,
    );
  if (report.blockers.length > 0) throw new RefusalError(report.blockers);
  const branch = report.branch!;
  const pr = report.pr.number!;
  say(`gate: ok (PR #${pr} green, no hold, no hot link, clean and pushed)`);
  const mergeCommit = mergePullRequest(root, pr, { vars: options.env });
  say(`merge: PR #${pr} merged; main pulled at ${mergeCommit.slice(0, 7)}`);
  deleteMergedBranch(root, branch, { vars: options.env });
  say(`clean-up: ${branch} deleted locally and on origin (verified), remotes pruned`);
  const logFile = appendLine(
    root,
    ceremonyDoneLine(branch, `PR #${pr}, merge commit ${mergeCommit.slice(0, 7)}`),
    options.now,
  );
  say(
    "log: RELEASE CEREMONY done written to today's log on main, uncommitted (main takes PRs only); the next `vibes-flow branch` carries it",
  );
  return { branch, pr, mergeCommit, logFile };
}
