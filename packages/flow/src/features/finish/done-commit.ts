import { join } from "node:path";
import { HEADER_MAX } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { flowRemote, git, mainRef, tryGit } from "../../git.ts";
import { ceremonyDoneLine } from "../ceremony/log.ts";
import {
  commitOwnLine,
  FLOW_TRAILER,
  flowMarks,
  ownMark,
  ownMessageArgs,
} from "../ceremony/own-commit.ts";
import { mergeRetrying, type PrView, waitSettled } from "./settle.ts";
import { type Synced, syncBranch } from "./sync.ts";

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

/** The revert subjects older flows wrote, before the `revert-done` trailer. */
const legacyRevertSubjects = (branch: string): string[] => [
  `docs(devnotes): revert RELEASE CEREMONY done ${branch}`,
  `docs(devnotes): revert the ${branch} release ceremony done line`,
  "docs(devnotes): revert the release ceremony done line",
];

/** Is `rev` the done commit for `branch`: its trailer, or a subject an older flow wrote? */
export function isDoneCommit(root: string, branch: string, rev = "HEAD"): boolean {
  if (flowMarks(root, rev).includes(ownMark("done", branch))) return true;
  return legacyDoneSubjects(branch).includes(git(root, ["log", "-1", "--format=%s", rev]));
}

/**
 * The done commit the branch carries now, or undefined: the newest of flow's done commits for
 * `branch` since `main`, unless a `revert-done` came after it (a merge that failed). A fix
 * committed on top of the done commit (after red CI) leaves it in place. Without a `main` ref to
 * count from, only HEAD is asked.
 */
export function doneCommitInPlace(root: string, branch: string): string | undefined {
  const out = tryGit(root, [
    "log",
    `--format=%x1d%H%x1f%s%x1f%(trailers:key=${FLOW_TRAILER},valueonly,separator=%x1e)`,
    `${mainRef(root)}..HEAD`,
  ]);
  if (out === undefined)
    return isDoneCommit(root, branch) ? git(root, ["rev-parse", "HEAD"]) : undefined;
  for (const entry of out.split("\x1d")) {
    const [sha, subject, marks] = entry.split("\x1f").map((f) => f.trim());
    if (!sha) continue;
    const kinds = (marks ?? "").split("\x1e").map((m) => m.trim());
    if (kinds.includes(ownMark("revert-done", branch))) return undefined;
    if (legacyRevertSubjects(branch).includes(subject ?? "")) return undefined;
    if (kinds.includes(ownMark("done", branch))) return sha;
    if (legacyDoneSubjects(branch).includes(subject ?? "")) return sha;
  }
  return undefined;
}

export interface DoneCommit {
  /** The done commit (with fixes committed on top, not HEAD). */
  readonly sha: string;
  /** The branch's head once in step with the remote: the commit CI runs on and the PR merges. */
  readonly head: string;
  /** Today's log for the operator (`<date>.md`, or `<date>-<login>.md` per person). */
  readonly logFile: string;
  /** False when the branch already carried the line (`doneCommitInPlace`): nothing was committed. */
  readonly committed: boolean;
  /** What `syncBranch` did with the remote: see `Synced`. */
  readonly synced: Synced;
}

/**
 * Write the `RELEASE CEREMONY done` line into the PR: append it to today's log on the branch,
 * commit that line alone (`commitOwnLine`, trailer `Vibes-Flow: done <branch>`) and bring the
 * remote up to date (`syncBranch`: one push when the branch is ahead, nothing when it is not;
 * never forced). It names the PR, not the merge commit: that is not known yet, and the PR links
 * it. A branch that already carries the line (`doneCommitInPlace`: the ceremony's `pr` step wrote
 * it before the PR opened, or a run stopped on red CI and a fix was committed on top) is not
 * written twice. `by PR`: the ceremony, before its PR has a number; that line is pushed with the
 * PR's first head, so it is left as it is (rewriting it would be a new commit and a new CI run).
 * Local-only (`pr` undefined, no remote): the line says `local merge` and nothing is pushed; it
 * lands with the local merge.
 */
export function commitDoneLine(
  root: string,
  branch: string,
  pr: number | "by PR" | undefined,
  now: Date = new Date(),
): DoneCommit {
  const inPlace = doneCommitInPlace(root, branch);
  const logFile = inPlace
    ? join(root, git(root, ["show", "--name-only", "--format=", inPlace]).split("\n")[0]!)
    : commitOwnLine(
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
  const sha = inPlace ?? git(root, ["rev-parse", "HEAD"]);
  const synced = syncBranch(root, branch);
  return {
    sha,
    head: synced === "pulled" || inPlace ? git(root, ["rev-parse", "HEAD"]) : sha,
    logFile,
    committed: !inPlace,
    synced,
  };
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
}

/** How a done-line commit went, for the log: committed or found, pushed or not. */
export function doneSaid(branch: string, pr: number | undefined, d: DoneCommit): string {
  const what = d.committed ? "committed on" : "already on";
  if (pr === undefined)
    return `log: RELEASE CEREMONY done ${what} ${branch}; it lands with the local merge`;
  const sent =
    d.synced === "pushed"
      ? " and pushed"
      : d.synced === "pulled"
        ? " (fast-forwarded to the remote's head)"
        : " (the remote has this head: nothing pushed)";
  return `log: RELEASE CEREMONY done ${what} ${branch}${sent}; it lands with PR #${pr}`;
}

/**
 * A refusal from a CI wait (`red-ci`, `ci-timeout`): CI did not pass yet, so nothing failed to
 * merge. The done line stays on the branch (a red PR never merges, and an abandoned one is closed
 * by the finish), and the resume waits again without writing it twice.
 */
export const isCiRefusal = (error: unknown): boolean =>
  error instanceof RefusalError &&
  error.refusals.some((r) => r.id === "red-ci" || r.id === "ci-timeout");

/**
 * Do `work` with the done line committed and pushed (`commitDoneLine`). If the merge fails (and
 * GitHub does not show the PR merged anyway), the done commit is reverted and pushed, and the
 * error goes on: the log claims no landing that failed. A CI refusal (`isCiRefusal`) is not a
 * failed merge: the done commit stays, and a rerun finds it. Returns the work's result, or
 * `undefined` when it threw but the PR merged all the same.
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
  say(doneSaid(branch, pr, done));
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
    if (isCiRefusal(error)) {
      say(`log: CI did not pass; the done commit stays on ${branch}, and a rerun waits again`);
      throw error;
    }
    try {
      revertDoneLine(root, branch, done);
    } catch (undo) {
      const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
      throw new Error(
        `${why(error)}\nand the done commit ${done.sha.slice(0, 7)} on ${branch} could not be reverted (${why(undo)}): revert it by hand before a rerun`,
      );
    }
    say(`log: the merge failed; the done commit is reverted on ${branch}`);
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
      if (o.pr) waitSettled(o.pr, d.head, o.settleSeconds);
      mergeRetrying(merge, o.pr ? o.settleSeconds : 0);
    },
    o,
  );
  return done.logFile;
}
