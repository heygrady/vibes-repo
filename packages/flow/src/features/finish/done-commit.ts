import { join } from "node:path";
import { HEADER_MAX } from "@heygrady/publish";
import { flowRemote, git } from "../../git.ts";
import { ceremonyDoneLine } from "../ceremony/log.ts";
import { commitOwnLine, flowMarks, ownMark, ownMessageArgs } from "../ceremony/own-commit.ts";

/** A long branch name is left out of a subject rather than pushing it past the commit check's
 * `HEADER_MAX`; the log line the commit carries and its trailer still name the branch. */
const fit = (withBranch: string, without: string): string =>
  withBranch.length <= HEADER_MAX ? withBranch : without;

/**
 * The subject of the commit that carries the done line into the PR: for people. Flow finds the
 * commit by its `Vibes-Flow: done <branch>` trailer, never by this text. Lowercase after the scope
 * (commitlint's `subject-case`), within the commit check's header limit.
 */
export const doneCommitMessage = (branch: string): string =>
  fit(
    `docs(devnotes): mark the ${branch} release ceremony done`,
    "docs(devnotes): mark the release ceremony done",
  );

/**
 * Subjects flow wrote before the trailer (2026-12-04), still recognised for history already
 * written: before 2026-12-03 `RELEASE CEREMONY done <branch>`, then the subject with the branch,
 * and flow 0.16.0's short form (20b3685) when the branch made it too long.
 */
const legacyDoneSubjects = (branch: string): string[] => [
  `docs(devnotes): RELEASE CEREMONY done ${branch}`,
  `docs(devnotes): mark the ${branch} release ceremony done`,
  "docs(devnotes): mark the release ceremony done",
];

/** Is `rev` the done commit for `branch`: its trailer, or a subject an older flow wrote? */
export function isDoneCommit(root: string, branch: string, rev = "HEAD"): boolean {
  if (flowMarks(root, rev).includes(ownMark("done", branch))) return true;
  return legacyDoneSubjects(branch).includes(git(root, ["log", "-1", "--format=%s", rev]));
}

export interface DoneCommit {
  readonly sha: string;
  /** Today's log for the operator (`<date>.md`, or `<date>-<login>.md` per person). */
  readonly logFile: string;
}

/**
 * Write the `RELEASE CEREMONY done` line into the PR: append it to today's log on the branch,
 * commit that line alone (`commitOwnLine`, trailer `Vibes-Flow: done <branch>`) and push (never
 * forced). It names the PR, not the merge commit: that is not known yet, and the PR links it. A
 * HEAD that already is this commit (the ceremony's `pr` step wrote it before the PR opened, or a
 * run stopped between the push and the merge) is pushed again, not written twice. `by PR`: the
 * ceremony, before its PR has a number. Local-only (`pr` undefined, no remote): the line says `local merge`
 * and nothing is pushed; it lands with the local merge.
 */
export function commitDoneLine(
  root: string,
  branch: string,
  pr: number | "by PR" | undefined,
  now: Date = new Date(),
): DoneCommit {
  let logFile: string;
  if (isDoneCommit(root, branch))
    logFile = join(root, git(root, ["show", "--name-only", "--format=", "HEAD"]).split("\n")[0]!);
  else
    logFile = commitOwnLine(
      root,
      ceremonyDoneLine(
        branch,
        pr === undefined ? "local merge" : typeof pr === "number" ? `PR #${pr}` : pr,
      ),
      doneCommitMessage(branch),
      "done",
      branch,
      now,
    ).logFile;
  push(root, branch);
  return { sha: git(root, ["rev-parse", "HEAD"]), logFile };
}

/** Push the branch to the remote; local-only, nothing to push to. */
function push(root: string, branch: string): void {
  const remote = flowRemote(root);
  if (remote) git(root, ["push", "-q", remote, branch]);
}

/** Undo the done commit on the branch (a new commit, pushed when there is a remote): the log claims no merge that failed. */
export function revertDoneLine(root: string, branch: string, done: DoneCommit): void {
  git(root, ["revert", "--no-commit", done.sha]);
  git(root, [
    "commit",
    "-q",
    ...ownMessageArgs(
      fit(
        `docs(devnotes): revert the ${branch} release ceremony done line`,
        "docs(devnotes): revert the release ceremony done line",
      ),
      "revert-done",
      branch,
    ),
  ]);
  push(root, branch);
}

export interface DoneLineOptions {
  readonly now?: Date;
  readonly say?: (line: string) => void;
  /** Did the PR merge after all? Asked when the work throws (a timeout after GitHub merged). */
  readonly merged?: () => boolean;
  /** What the log line says stopped, when the done commit is reverted (default "the merge failed"). */
  readonly stopped?: string;
}

/**
 * Do `work` with the done line committed and pushed (`commitDoneLine`). If it throws (and GitHub
 * does not show the PR merged anyway), the done commit is reverted and pushed, and the error goes
 * on: the log claims no landing that failed. Returns the work's result, or `undefined` when it
 * threw but the PR merged all the same.
 */
export function withDoneLine<T>(
  root: string,
  branch: string,
  pr: number | undefined,
  work: (done: DoneCommit) => T,
  o: DoneLineOptions = {},
): { readonly done: DoneCommit; readonly value?: T } {
  const say = o.say ?? (() => {});
  const done = commitDoneLine(root, branch, pr, o.now);
  say(
    pr === undefined
      ? `log: RELEASE CEREMONY done committed on ${branch}; it lands with the local merge`
      : `log: RELEASE CEREMONY done committed on ${branch} and pushed; it lands with PR #${pr}`,
  );
  try {
    return { done, value: work(done) };
  } catch (error) {
    let merged = false;
    try {
      merged = o.merged?.() ?? false;
    } catch {
      merged = false;
    }
    if (merged) return { done };
    try {
      revertDoneLine(root, branch, done);
    } catch (undo) {
      const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
      throw new Error(
        `${why(error)}\nand the done commit ${done.sha.slice(0, 7)} on ${branch} could not be reverted (${why(undo)}): revert it by hand before a rerun`,
      );
    }
    say(`log: ${o.stopped ?? "the merge failed"}; the done commit is reverted on ${branch}`);
    throw error;
  }
}

export interface MergeWithDoneOptions extends DoneLineOptions {
  /** The PR as GitHub sees it (head commit, `mergeable`): read after the push until it settles. */
  readonly pr?: () => PrView;
  /**
   * Wait for the PR's checks on the pushed head (`waitForChecks`), before the merge: a required
   * check on `main` starts again on the done commit, and GitHub refuses the merge until it is green.
   */
  readonly checks?: () => void;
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
 * Bounded; on giving up the merge runs anyway and GitHub's own refusal is reported. A read every
 * `pauseSeconds` (2); tests pass 0.
 */
export function waitSettled(
  read: () => PrView,
  sha: string,
  settleSeconds = 60,
  pauseSeconds = 2,
): void {
  const until = Date.now() + settleSeconds * 1000;
  for (;;) {
    const pr = read();
    if (pr.head === sha && pr.mergeable !== "UNKNOWN") return;
    if (Date.now() >= until) return;
    sleep(pauseSeconds);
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
 * Merge a PR with its done line in it: the done commit, pushed, its checks waited on (`checks`),
 * then `merge`. The push starts CI on the new head; under a required check GitHub refuses the merge
 * until that run is green, so it is waited for rather than retried into a revert (each revert a
 * push, each push another run). When the checks are already green on the done commit (the landing
 * pushed it before its CI wait, `land-pr.ts`) the wait is one read. A failed wait or merge reverts
 * the done commit (`withDoneLine`). Nothing is written on `main`: the line lands with the PR.
 * Returns the log file the line went into.
 */
export function mergeWithDoneLine(
  root: string,
  branch: string,
  pr: number | undefined,
  merge: () => void,
  o: MergeWithDoneOptions = {},
): string {
  const { done } = withDoneLine(
    root,
    branch,
    pr,
    (d) => {
      o.checks?.();
      if (o.pr) waitSettled(o.pr, d.sha, o.settleSeconds);
      mergeRetrying(merge, o.pr ? o.settleSeconds : 0);
    },
    o,
  );
  return done.logFile;
}
