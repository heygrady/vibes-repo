import { RefusalError } from "../../errors.ts";
import { currentBranch, git, mainRef, tryGit, unpushedCount, withGitMemo } from "../../git.ts";
import { crossRepoLinks } from "../../links.ts";
import { withLock } from "../ceremony/lock.ts";
import { readEvents } from "../ceremony/log.ts";
import { openState } from "../ceremony/state.ts";
import { commitDoneLine, doneSaid, mergeWithDoneLine } from "../finish/done-commit.ts";
import { land } from "../finish/land.ts";
import { toMain } from "../finish/to-main.ts";
import { blockers } from "../finish/next-step.ts";
import { type PrFacts, readPr } from "../finish/pr.ts";
import { refuseDraft, waitForChecks, type WaitOptions } from "../finish/wait.ts";
import { mergePr, type Watched, watchRelease, type WatchOptions } from "./github.ts";
import { clearLandRecord, type LandRecord, readLandRecord, writeLandRecord } from "./record.ts";
import { type LandStep, landLabel } from "./steps.ts";

export interface LandOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
  readonly now?: Date;
  /** The branch and PR to land (the ceremony passes its own); default the current branch's. */
  readonly start?: { readonly branch: string; readonly pr: number };
  /** The feature PR's CI wait (`finish/wait.ts`). */
  readonly wait?: WaitOptions;
  /** The workflow watches on `main`. */
  readonly watch?: Omit<WatchOptions, "env">;
}

export interface LandResult {
  /** Unset when there was nothing to land (on `main` with no landing open). */
  readonly branch?: string;
  readonly pr?: number;
  readonly mergeCommit?: string;
  /** The PR brought versions, so the release run on its merge tagged and published them. */
  readonly versioned?: boolean;
  /** The steps this run did, in order (a resumed run lists only the rest). */
  readonly steps: readonly LandStep[];
}

/** A PR by number, read with the same state machine as a branch's (`finish/pr.ts`). */
const prByNumber = (root: string, n: number, env?: NodeJS.ProcessEnv): PrFacts => {
  const facts = readPr(root, String(n), env);
  if (facts.error) throw new Error(`cannot read PR #${n}: ${facts.error}`);
  return facts;
};

/** Where the landing starts: the record, the given branch and PR, or the current branch's PR. */
function startRecord(
  root: string,
  o: LandOptions,
  here: string | undefined,
): LandRecord | undefined {
  const record = readLandRecord(root);
  if (record) {
    if (here !== undefined && here !== "main" && record.branch && here !== record.branch)
      throw new RefusalError(
        ["ceremony-state"],
        `a landing is open for ${record.branch} (.git/vibes-flow-land.json), but the tree is on ${here}`,
      );
    return record;
  }
  if (o.start) return { branch: o.start.branch, pr: o.start.pr, done: [] };
  if (here === undefined) throw new RefusalError(["on-main"], "HEAD is detached");
  if (here === "main") return undefined;
  const pr = readPr(root, here, o.env);
  if (pr.error) throw new Error(`cannot read the PR: ${pr.error}`);
  if (pr.number === undefined || pr.state === "none") throw new RefusalError(["no-pr"]);
  if (pr.state === "closed")
    throw new Error(`the PR for ${here} (#${pr.number}) was closed without merging`);
  return { branch: here, pr: pr.number, done: [] };
}

/**
 * The merge gate, as `finish` has it: an open hold, a hot link, and (on the branch) unpushed
 * commits refuse; so does a PR GitHub says conflicts with `main`. Uncommitted files do not: they
 * are not in the merge, and the finish carries them to `main` (`finish/to-main.ts`).
 */
function gate(root: string, branch: string, pr: PrFacts, here: boolean): void {
  const found = blockers({
    branch,
    dirty: 0,
    unpushed: here ? unpushedCount(root) : 0,
    pr: { ...pr, state: "open-green" },
    reusedBranch: false,
    holds: openState(readEvents(root)).holds.length,
    ceremonies: 0,
    linked: crossRepoLinks(root).filter((l) => l.state === "linked").length,
  });
  if (found.length > 0) throw new RefusalError(found);
}

/**
 * Does the PR change a `CHANGELOG.md`? The version step writes one per package it bumps, and
 * `release.yml` runs on exactly that (its `paths` filter: any CHANGELOG.md), so this says whether a
 * release run will start on the merge. Read against `main` as the remote has it.
 */
function bringsVersions(root: string): boolean {
  const changed = tryGit(root, ["diff", "--name-only", `${mainRef(root)}...HEAD`]) ?? "";
  return changed.split("\n").some((p) => p === "CHANGELOG.md" || p.endsWith("/CHANGELOG.md"));
}

/** The watch's check-box detail: the release run green, superseded, or no workflow. */
function watched(w: Watched, sha: string): string {
  const at = sha.slice(0, 7);
  if (w.state === "no-workflow") return `no release workflow to watch on ${at}`;
  if (w.state === "superseded")
    return `release run on ${at} superseded by ${w.by ?? "a newer run"}`;
  return `release run green on ${at}${w.url ? ` (${w.url})` : ""}`;
}

/**
 * Land a PR in GitHub mode (docs/run.md, `land`): wait for its CI, merge it with a merge commit,
 * watch the release workflow's run on the merge commit when the PR brings versions (it tags and
 * publishes them; the ceremony versioned on the PR), then finish: `main` pulled, the
 * branch deleted locally and on origin, pruned. The done line is committed into the PR before
 * the CI wait (`finish/done-commit.ts`; it stays on red CI, and is reverted if the merge fails); nothing is written on `main`. Each step is recorded in
 * `.git/vibes-flow-land.json` as it succeeds; a refusal (red CI, a conflict, a failed workflow, a
 * timeout) stops with the record in place, and a rerun, from the branch or from `main`, resumes.
 * A step already done on GitHub (the PR merged meanwhile) is read, not done again. It holds the
 * tree's lock while it runs (`ceremony/lock.ts`); inside a ceremony, the ceremony's.
 */
export function landPr(root: string, o: LandOptions = {}): LandResult {
  return withGitMemo(() => {
    const here = currentBranch(root);
    const branch =
      o.start?.branch ?? readLandRecord(root)?.branch ?? (here === "main" ? undefined : here);
    return withLock(root, "land", branch, () => runLand(root, o, here));
  });
}

/**
 * `here`: the branch the tree was on when the run began, read once before the lock. Each later
 * step reads it again: a CI or release wait is minutes long, and the tree may move meanwhile.
 */
function runLand(root: string, o: LandOptions, here: string | undefined): LandResult {
  const say = o.say ?? (() => {});
  const env = o.env;
  let record = startRecord(root, o, here);
  const steps: LandStep[] = [];
  if (!record) {
    say("nothing to land: no landing is open");
    return { steps };
  }
  // Each step done is saved and said as its check box, with what it found.
  const save = (patch: Partial<LandRecord>, step?: LandStep, detail?: string) => {
    record = { ...record!, ...patch, done: step ? [...record!.done, step] : record!.done };
    writeLandRecord(root, record);
    if (step) {
      steps.push(step);
      say(`[x] ${landLabel(step)}${detail ? `: ${detail}` : ""}`);
    }
  };
  const todo = (step: LandStep) => !record!.done.includes(step);
  writeLandRecord(root, record);

  if (record.pr !== undefined && todo("merge")) {
    const facts = prByNumber(root, record.pr, env);
    if (facts.state === "merged") {
      if (todo("ci")) save({}, "ci", "the PR is already merged");
      save({ mergeCommit: facts.mergeCommit }, "merge", `PR #${record.pr} was already merged`);
    } else if (facts.state === "closed")
      throw new Error(`PR #${record.pr} was closed without merging`);
    else if (facts.draft) refuseDraft(record.pr);
  }

  if (todo("ci")) {
    const branch = record.branch!;
    const wait = () =>
      waitForChecks(root, branch, {
        env,
        ...o.wait,
        redHint: `the done commit stays on ${branch}: commit the fix and rerun (it pushes once, then waits); after a re-run of the failed job on GitHub, rerun to wait on it`,
      });
    // The done line is pushed before the wait, so the run waited on is the final head's: one CI
    // run per landing even under a required check (the push cancels the older run). A resume
    // finds the line in place and pushes only what is new (a fix), or nothing: then it waits on
    // the head's runs as they are, a re-run in progress included. Red leaves the line in place.
    if (currentBranch(root) === branch) {
      // Unpushed commits are no refusal here: the done line's push sends them, once.
      gate(root, branch, prByNumber(root, record.pr!, env), false);
      save({ versioned: bringsVersions(root) });
      say(doneSaid(branch, record.pr, commitDoneLine(root, branch, record.pr, o.now)));
    }
    const pr = wait();
    save({}, "ci", `checks green on PR #${pr.number}`);
  }

  if (todo("merge")) {
    const branch = record.branch!;
    const n = record.pr!;
    const onTree = currentBranch(root);
    gate(root, branch, prByNumber(root, n, env), onTree === branch);
    // The done line goes into the PR, so it is committed on the branch: never switched to here.
    if (onTree !== branch)
      throw new RefusalError(
        ["ceremony-state"],
        `the merge commits the done line on ${branch}, but the tree is on ${onTree ?? "a detached HEAD"}: switch to ${branch} and rerun`,
      );
    const got: { facts?: PrFacts } = {};
    const read = (): PrFacts => (got.facts = prByNumber(root, n, env));
    mergeWithDoneLine(
      root,
      branch,
      n,
      () => {
        mergePr(root, n, env);
        const facts = read();
        if (facts.state !== "merged")
          throw new Error(`gh merged PR #${n}, but GitHub shows it ${facts.state}`);
      },
      {
        now: o.now,
        say,
        merged: () => read().state === "merged",
        pr: () => prByNumber(root, n, env),
        // Green already when the ci step waited on the done commit; a rerun's new one is waited for.
        checks: () => void waitForChecks(root, branch, { env, ...o.wait }),
        settleSeconds: o.wait?.settleSeconds,
      },
    );
    const mergeCommit = got.facts?.mergeCommit;
    save({ mergeCommit }, "merge", `PR #${n} merged at ${mergeCommit?.slice(0, 7) ?? "?"}`);
  }

  if (todo("release")) {
    const sha = record.mergeCommit ?? git(root, ["rev-parse", mainRef(root)]);
    if (record.versioned === false)
      save(
        {},
        "release",
        "nothing versioned: no release run to watch (release.yml runs on a CHANGELOG change)",
      );
    else save({}, "release", watched(watchRelease(root, sha, { env, ...o.watch }), sha));
  }

  if (todo("finish")) {
    if (record.branch && record.pr !== undefined)
      land(
        root,
        record.branch,
        { number: record.pr, mergeCommit: record.mergeCommit },
        { env, say: (l) => say(`finish: ${l}`) },
      );
    else toMain(root);
    save({}, "finish", "on an up-to-date main");
  }

  const result: LandResult = {
    branch: record.branch,
    pr: record.pr,
    mergeCommit: record.mergeCommit,
    ...(record.versioned === undefined ? {} : { versioned: record.versioned }),
    steps,
  };
  clearLandRecord(root);
  return result;
}
