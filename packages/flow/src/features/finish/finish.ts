import { deleteMergedBranch } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { currentBranch, flowRemote, git, inLinkedWorktree, withGitMemo } from "../../git.ts";
import { withLock } from "../ceremony/lock.ts";
import { mergePr } from "../land/github.ts";
import { status } from "../../status.ts";
import { mergeWithDoneLine } from "./done-commit.ts";
import { land } from "./land.ts";
import { readPr } from "./pr.ts";
import { expiredScratchNudge } from "./scratch-nudge.ts";
import { mergeLocal, toMain } from "./to-main.ts";
import { waitForChecks, type WaitOptions } from "./wait.ts";

export interface FinishResult {
  readonly branch: string;
  /** The PR it merged; unset local-only (a local `--no-ff` merge, no PR). */
  readonly pr?: number;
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
  /** The wait for the PR's checks on the done commit before the merge (`wait.ts`). */
  readonly wait?: WaitOptions;
}

/**
 * The scripted tail of a ceremony outside GitHub mode: gate, the done line committed into the PR,
 * merge, resync, delete the branch (verified). A failed merge reverts the done commit
 * (`done-commit.ts`); after the merge nothing is written on `main`. The gate is `status`'s
 * blockers (a green PR, no hold, no hot link, nothing unpushed), so a refusal here is exactly
 * what `status` already showed. Uncommitted files (another session's) are carried to `main`
 * (`to-main.ts`). The merge is
 * `--merge` and nothing else. A PR already merged (on GitHub, by hand) is not merged again:
 * finish only lands it locally (`land.ts`). Local-only (no remote, `flowRemote`): the same gate
 * without the PR, the done line committed on the branch, a local `--no-ff` merge into `main`
 * (`mergeLocal`) and `git branch -d`; nothing is pushed. It holds the tree's lock (`lock.ts`) as
 * the ceremony does: refused while another process's ceremony or landing runs.
 */
export function finish(root: string, options: FinishOptions = {}): FinishResult {
  return withGitMemo(() =>
    withLock(root, "ceremony", currentBranch(root), () =>
      flowRemote(root) ? finishPr(root, options) : finishLocal(root, options),
    ),
  );
}

function finishPr(root: string, options: FinishOptions): FinishResult {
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
    checks: () => void waitForChecks(root, branch, { env: options.env, ...options.wait }),
    settleSeconds: options.settleSeconds,
  });
  toMain(root);
  const mergeCommit = git(root, ["rev-parse", "HEAD"]);
  say(`merge: PR #${pr} merged; main pulled at ${mergeCommit.slice(0, 7)}`);
  const remote = flowRemote(root)!;
  deleteMergedBranch(root, branch, { vars: options.env, remote });
  say(`clean-up: ${branch} deleted locally and on ${remote} (verified), remotes pruned`);
  const nudge = expiredScratchNudge(root);
  if (nudge) say(nudge);
  return { branch, pr, mergeCommit, logFile };
}

/** Local-only: gate (no hold, no hot link), done line, `--no-ff` merge into `main`, delete. */
function finishLocal(root: string, options: FinishOptions): FinishResult {
  const say = options.say ?? (() => {});
  const report = status(root, { env: options.env });
  if (report.blockers.length > 0) throw new RefusalError(report.blockers);
  if (inLinkedWorktree(root))
    throw new RefusalError(
      ["worktree"],
      "local-only: main is checked out in the main tree; finish the branch from there",
    );
  const branch = report.branch!;
  say("gate: ok (local-only: no PR, no hold, no hot link)");
  const logFile = mergeWithDoneLine(root, branch, undefined, () => mergeLocal(root, branch), {
    now: options.now,
    say,
  });
  const mergeCommit = git(root, ["rev-parse", "HEAD"]);
  say(`merge: ${branch} merged into main with --no-ff at ${mergeCommit.slice(0, 7)}`);
  git(root, ["branch", "-q", "-d", branch]);
  say(`clean-up: ${branch} deleted (local-only: no remote to clean)`);
  const nudge = expiredScratchNudge(root);
  if (nudge) say(nudge);
  return { branch, mergeCommit, logFile };
}
