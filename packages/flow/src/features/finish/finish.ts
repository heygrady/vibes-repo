import { deleteMergedBranch } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { git } from "../../git.ts";
import { mergePr } from "../land/github.ts";
import { status } from "../../status.ts";
import { mergeWithDoneLine } from "./done-commit.ts";
import { land } from "./land.ts";
import { readPr } from "./pr.ts";
import { toMain } from "./to-main.ts";

export interface FinishResult {
  readonly branch: string;
  readonly pr: number;
  readonly mergeCommit: string;
  /** The log file the done line went into, committed in the PR; unset when it merged elsewhere. */
  readonly logFile?: string;
}

export interface FinishOptions {
  /** The environment `gh` runs in (a stub on PATH in tests). */
  readonly env?: NodeJS.ProcessEnv;
  /** Each step as it happens. */
  readonly say?: (line: string) => void;
  readonly now?: Date;
  /** Seconds to let GitHub settle after the done-line push (default 60; tests pass 0). */
  readonly settleSeconds?: number;
}

/**
 * The scripted tail of a ceremony outside GitHub mode: gate, the done line committed into the PR,
 * merge, resync, delete the branch (verified). A failed merge reverts the done commit
 * (`done-commit.ts`); after the merge nothing is written on `main`. The gate is `status`'s
 * blockers (a green PR, no hold, no hot link, nothing unpushed), so a refusal here is exactly
 * what `status` already showed. Uncommitted files (another session's) are carried to `main`
 * (`to-main.ts`). The merge is
 * `--merge` and nothing else. A PR already merged (on GitHub, by hand) is not merged again:
 * finish only lands it locally (`land.ts`).
 */
export function finish(root: string, options: FinishOptions = {}): FinishResult {
  const say = options.say ?? (() => {});
  const report = status(root, { env: options.env });
  const { pr: facts } = report;
  if (facts.state === "merged" && !report.reusedBranch && report.branch)
    return land(
      root,
      report.branch,
      { number: facts.number!, mergeCommit: facts.mergeCommit },
      options,
    );
  if (report.blockers.length > 0) throw new RefusalError(report.blockers);
  const branch = report.branch!;
  const pr = report.pr.number!;
  say(`gate: ok (PR #${pr} green, no hold, no hot link, pushed)`);
  const logFile = mergeWithDoneLine(root, branch, pr, () => mergePr(root, pr, options.env), {
    now: options.now,
    say,
    merged: () => readPr(root, String(pr), options.env).state === "merged",
    pr: () => readPr(root, String(pr), options.env),
    settleSeconds: options.settleSeconds,
  });
  toMain(root);
  const mergeCommit = git(root, ["rev-parse", "HEAD"]);
  say(`merge: PR #${pr} merged; main pulled at ${mergeCommit.slice(0, 7)}`);
  deleteMergedBranch(root, branch, { vars: options.env });
  say(`clean-up: ${branch} deleted locally and on origin (verified), remotes pruned`);
  return { branch, pr, mergeCommit, logFile };
}
