import { join, relative } from "node:path";
import { git } from "../../git.ts";
import { appendLine, ceremonyDoneLine } from "../ceremony/log.ts";

/** The longest conventional header the commit check takes (vibes-hooks, commitlint's default). */
const HEADER_MAX = 72;
/** A long branch name is left out of a subject rather than pushing it past `HEADER_MAX`; the log
 * line the commit carries still names the branch and the PR. */
const fit = (withBranch: string, without: string): string =>
  withBranch.length <= HEADER_MAX ? withBranch : without;

/**
 * The subject of the commit that carries the done line into the PR. Lowercase after the scope, so
 * a repo with commitlint's `subject-case` takes it (stock-vibes refused the old upper-case one),
 * and at most 72 characters (stock-vibes' hook refused it for `feat/market-store-backfill`).
 */
export const doneCommitMessage = (branch: string): string =>
  fit(
    `docs(devnotes): mark the ${branch} release ceremony done`,
    "docs(devnotes): mark the release ceremony done",
  );
/** The subject a run before 2026-12-03 wrote; a HEAD carrying it is the done commit too. */
const legacyDoneCommitMessage = (branch: string): string =>
  `docs(devnotes): RELEASE CEREMONY done ${branch}`;

export interface DoneCommit {
  readonly sha: string;
  /** Today's log for the operator (`<date>.md`, or `<date>-<login>.md` per person). */
  readonly logFile: string;
}

/**
 * Write the `RELEASE CEREMONY done` line into the PR: append it to today's log on the branch,
 * commit it alone and push (never forced). It names the PR, not the merge commit: that is not
 * known yet, and the PR links it. A HEAD that already is this commit (a run stopped between the
 * push and the merge) is pushed again, not written twice.
 */
export function commitDoneLine(
  root: string,
  branch: string,
  pr: number,
  now: Date = new Date(),
): DoneCommit {
  const message = doneCommitMessage(branch);
  let logFile: string;
  const head = git(root, ["log", "-1", "--format=%s"]);
  const ours = [
    message,
    legacyDoneCommitMessage(branch),
    `docs(devnotes): mark the ${branch} release ceremony done`,
  ];
  if (ours.includes(head))
    logFile = join(root, git(root, ["show", "--name-only", "--format=", "HEAD"]).split("\n")[0]!);
  else {
    logFile = appendLine(root, ceremonyDoneLine(branch, `PR #${pr}`), now);
    const rel = relative(root, logFile);
    git(root, ["add", "--", rel]);
    git(root, ["commit", "-q", "-m", message, "--", rel]);
  }
  git(root, ["push", "-q", "origin", branch]);
  return { sha: git(root, ["rev-parse", "HEAD"]), logFile };
}

/** Undo the done commit on the branch (a new commit, pushed): the log claims no merge that failed. */
export function revertDoneLine(root: string, branch: string, done: DoneCommit): void {
  git(root, ["revert", "--no-commit", done.sha]);
  git(root, [
    "commit",
    "-q",
    "-m",
    fit(
      `docs(devnotes): revert the ${branch} release ceremony done line`,
      "docs(devnotes): revert the release ceremony done line",
    ),
  ]);
  git(root, ["push", "-q", "origin", branch]);
}

export interface MergeWithDoneOptions {
  readonly now?: Date;
  readonly say?: (line: string) => void;
  /** Did the PR merge after all? Asked when `merge` throws (a timeout after GitHub merged). */
  readonly merged?: () => boolean;
  /** The PR as GitHub sees it (head commit, `mergeable`): read after the push until it settles. */
  readonly pr?: () => PrView;
  /** How long to wait for GitHub to catch up with the push, and to retry its refusals (60 s). */
  readonly settleSeconds?: number;
}

/** What the wait reads: GitHub's head commit for the PR and its mergeability. */
export interface PrView {
  readonly head?: string;
  readonly mergeable?: string;
}

const sleep = (seconds: number) =>
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);

/**
 * Wait until GitHub has caught up with the push: the PR's head is the pushed commit and its
 * mergeability is no longer `UNKNOWN`. Right after a push GitHub may still answer for the old head
 * (MERGEABLE), then recompute, and a merge in that window is refused (seen 2026-12-03, PR #99).
 * Bounded; on giving up the merge runs anyway and GitHub's own refusal is reported.
 */
export function waitSettled(read: () => PrView, sha: string, settleSeconds = 60): void {
  const until = Date.now() + settleSeconds * 1000;
  for (;;) {
    const pr = read();
    if (pr.head === sha && pr.mergeable !== "UNKNOWN") return;
    if (Date.now() >= until) return;
    sleep(2);
  }
}

/** GitHub's refusals that mean "not yet" rather than "no": a push it has not settled. */
const TRANSIENT = /not mergeable|Base branch was modified/i;

/** Merge, retrying GitHub's "not yet" refusals (above) until `settleSeconds` have passed. */
export function mergeRetrying(merge: () => void, settleSeconds = 60, pauseSeconds = 5): void {
  const until = Date.now() + settleSeconds * 1000;
  for (;;) {
    try {
      merge();
      return;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      if (!TRANSIENT.test(why) || Date.now() >= until) throw error;
      sleep(pauseSeconds);
    }
  }
}

/**
 * Merge a PR with its done line in it: the done commit, pushed, then `merge`. If the merge fails
 * (and GitHub does not show the PR merged anyway), the done commit is reverted and pushed, and the
 * merge's error goes on. Nothing is written on `main`: the line lands with the PR. Safe because
 * `main` has no required status checks (repo-doctor `requiredChecksRow`), so the extra
 * devnotes-only commit does not hold the merge. Returns the log file the line went into.
 */
export function mergeWithDoneLine(
  root: string,
  branch: string,
  pr: number,
  merge: () => void,
  o: MergeWithDoneOptions = {},
): string {
  const say = o.say ?? (() => {});
  const done = commitDoneLine(root, branch, pr, o.now);
  say(`log: RELEASE CEREMONY done committed on ${branch} and pushed; it lands with PR #${pr}`);
  if (o.pr) waitSettled(o.pr, done.sha, o.settleSeconds);
  try {
    mergeRetrying(merge, o.pr ? o.settleSeconds : 0);
  } catch (error) {
    let merged = false;
    try {
      merged = o.merged?.() ?? false;
    } catch {
      merged = false;
    }
    if (merged) return done.logFile;
    try {
      revertDoneLine(root, branch, done);
    } catch (undo) {
      const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
      throw new Error(
        `${why(error)}\nand the done commit ${done.sha.slice(0, 7)} on ${branch} could not be reverted (${why(undo)}): revert it by hand before a rerun`,
      );
    }
    say(`log: the merge failed; the done commit is reverted on ${branch} and pushed`);
    throw error;
  }
  return done.logFile;
}
