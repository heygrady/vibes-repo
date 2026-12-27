import { writeFileSync } from "node:fs";
import { planVersions, releaseAfterMerge } from "@heygrady/publish";
import { vibesConfigOrUndefined } from "@heygrady/vibes-config";
import { RefusalError } from "../../errors.ts";
import { currentBranch, flowRemote, git, inLinkedWorktree, withGitMemo } from "../../git.ts";
import { dirtyGroups, formatDirty, undeclared } from "../finish/dirty.ts";
import { openBranch } from "../branch/open.ts";
import { finish } from "../finish/finish.ts";
import { syncBranch } from "../finish/sync.ts";
import { waitForChecks, type WaitOptions } from "../finish/wait.ts";
import type { WatchOptions } from "../land/github.ts";
import { landPr, type LandResult } from "../land/land-pr.ts";
import { defaultMode, githubMode } from "../land/mode.ts";
import { ceremonyLine, clockOf, readEvents } from "./log.ts";
import { commitOwnLine } from "./own-commit.ts";
import { withLock } from "./lock.ts";
import { hotLinks, pinAll, relinkAll } from "./pin.ts";
import type { CeremonyMode } from "./progress.ts";
import { prStep } from "./pr-step.ts";
import {
  type CeremonyRecord,
  clearRecord,
  gitDirFile,
  openRecord,
  readRecord,
  writeRecord,
} from "./resume.ts";
import { realShell, type Shell, tail } from "./shell.ts";
import { ceremonyOpen, openState } from "./state.ts";
import { refuseUnversionable, versionOrUndo } from "./version-step.ts";

export interface CeremonyOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly say?: (line: string) => void;
  readonly now?: Date;
  /** Cut this branch after the merge (with `what` for its BRANCH OPEN line). */
  readonly next?: { readonly name: string; readonly what: string };
  /** Runs `yarn check`, `yarn test` and the pin installs; tests inject a stub. */
  readonly shell?: Shell;
  readonly wait?: WaitOptions;
  /** GitHub mode: the landing's workflow watches (`land/github.ts`). */
  readonly watch?: Omit<WatchOptions, "env">;
  /** Outside GitHub mode: go through (default; `publish.checkpoint` in vibes.json makes `checkpoint` the default), stop at the checkpoint, or go on from it (`merge`). */
  readonly mode?: CeremonyMode;
  /** Outside GitHub mode: version what the changesets compute (default true); false is `--skip-version`. */
  readonly version?: boolean;
}

export interface CeremonyResult {
  readonly branch: string;
  /** The PR; unset local-only (no remote: the merge is a local `--no-ff` one, no PR). */
  readonly pr?: number;
  /** False when it stopped at the checkpoint (outside GitHub mode, when the repo or the run asked for a checkpoint: waits for `--merge`). */
  readonly merged: boolean;
  readonly checkpoint: boolean;
  /** GitHub mode: the ceremony landed the PR (`vibes-flow land`): this is what it did. */
  readonly landed?: LandResult;
  readonly mergeCommit?: string;
  /** The steps this run did, in order (a resumed run lists only the rest). */
  readonly steps: readonly string[];
  readonly next?: string;
}

/**
 * The release ceremony (docs/run.md). In GitHub mode it versions on the branch without tags,
 * commits the done line and pushes once (the PR's one CI run), then lands it (`vibes-flow land`:
 * CI, merge, the release run that tags and publishes, finish) and cuts `next`. Outside GitHub mode it versions on the branch, waits
 * for CI and merges (the default, `"through"`); `mode: "checkpoint"` (`--checkpoint`, or
 * `publish.checkpoint` in vibes.json) stops at the ready-to-merge checkpoint and `"merge"` goes on
 * from there. Each step is recorded in
 * `.git/vibes-flow-ceremony.json` when it succeeds; a refusal or failure stops with the record in
 * place and a rerun resumes at the step that stopped. A record from another branch is refused,
 * never overwritten. It holds the tree's lock while it runs (`lock.ts`): a second ceremony, a
 * commit pass or a branch move from another process is refused until it ends. Local-only (no
 * remote, `git.ts` `flowRemote`): the same steps outside GitHub mode, with `pr` and `wait` no-ops
 * and `finish` a local `--no-ff` merge into `main`; nothing is pushed.
 */
export function ceremony(root: string, o: CeremonyOptions = {}): CeremonyResult {
  return withGitMemo(() => {
    const here = currentBranch(root);
    const branch = readRecord(root)?.branch ?? here;
    return withLock(root, "ceremony", branch, () => runCeremony(root, o, here));
  });
}

/** `here`: the branch the tree was on when the run began, read once before the lock. */
function runCeremony(root: string, o: CeremonyOptions, here: string | undefined): CeremonyResult {
  const say = o.say ?? (() => {});
  const shell = o.shell ?? realShell(o.env);
  const now = o.now ?? new Date();
  const local = flowRemote(root) === undefined;
  const github = !local && githubMode(root);
  const mode = o.mode ?? defaultMode(root);
  // Before anything is read or written: outside GitHub mode the ceremony versions on the branch
  // and tags, and tags belong to every worktree of the repo, not to this one.
  if (!github && inLinkedWorktree(root)) throw new RefusalError(["worktree"]);
  let record = openRecord(root, here, say, o.env);
  if (!record) {
    if (here === undefined || here === "main") throw new RefusalError(["on-main"]);
    record = { branch: here, done: [], pinned: [], next: o.next };
  } else if (here !== undefined && here !== "main" && here !== record.branch) {
    throw new RefusalError(
      ["ceremony-state"],
      `a ceremony is open for ${record.branch}, but the tree is on ${here}: finish it from its branch`,
    );
  }
  if (o.next && !record.next) record = { ...record, next: o.next };
  const branch = record.branch;
  const steps: string[] = [];
  const save = (patch: Partial<CeremonyRecord>, step?: string) => {
    record = {
      ...record!,
      ...patch,
      done: step ? [...record!.done, step] : (patch.done ?? record!.done),
    };
    writeRecord(root, record);
    if (step) steps.push(step);
  };
  const todo = (step: string) => !record!.done.includes(step);
  // The merge: the landing in GitHub mode, the finish outside it.
  const merged = () => !todo(github ? "land" : "finish");

  // Every refusal that needs no network comes before anything is written or committed, on a
  // resume too (until the merge: after it the tree is main's).
  if (!merged()) refuseDirty(root);
  if (o.version !== false && !merged() && todo("version")) refuseUnversionable(root);
  if (todo("announce")) {
    const holds = openState(readEvents(root)).holds;
    if (holds.length > 0) throw new RefusalError(["hold"], holds.map((h) => h.text).join("; "));
    if (!ceremonyOpen(openState(readEvents(root)), branch)) {
      commitOwnLine(
        root,
        ceremonyLine(branch, clockOf(now), 15),
        `docs(devnotes): announce the ${branch} release ceremony`,
        "announce",
        branch,
        now,
      );
      say(`announce: RELEASE CEREMONY ${branch} written and committed`);
    } else say("announce: a RELEASE CEREMONY line is already open");
    save({}, "announce");
  }

  if (todo("clean")) {
    refuseDirty(root);
    save({}, "clean");
  }

  // A resume before the gate pins again: a tag released since the last run replaces the old pin.
  const repin = !todo("pin") && todo("gate") && record.pinned.length > 0;
  if (todo("pin") || repin) {
    const hot = hotLinks(root);
    const all = [...hot, ...record.pinned.filter((p) => !hot.some((h) => h.name === p.name))];
    if (all.length === 0) say("pin: no hot cross-repo links");
    else {
      for (const line of pinAll(root, all, shell)) say(`pin: ${repin ? "re-pin " : ""}${line}`);
      save({ pinned: all });
    }
    if (!repin) save({}, "pin");
  }

  if (todo("gate")) {
    const log = gitDirFile(root, "vibes-flow-gate.log");
    for (const args of [["check"], ["test"]]) {
      const done = shell(root, "yarn", args);
      writeFileSync(log, done.output);
      if (done.status !== 0)
        throw new RefusalError(
          ["gate-failed"],
          `yarn ${args.join(" ")} (exit ${done.status}; the whole output: ${log}):\n${tail(done.output)}${
            record.pinned.length > 0
              ? `\nLinks were pinned (${record.pinned.map((p) => p.name).join(", ")}). If the failure is a pinned tag lacking code this branch uses, release that repo first (its ceremony), then rerun: a rerun pins again at the newest tag.`
              : ""
          }`,
        );
      say(`gate: yarn ${args.join(" ")} passed`);
    }
    save({}, "gate");
  }

  // Version after the gate: a gate failure and resume re-pins, and tags cut before it would keep
  // the old pins (football-scans embeddings@0.1.0 held rig-core@0.3.0 that way). In GitHub mode
  // the versions ride the PR untagged: CI on main tags them on the merge commit and publishes, one
  // release run per ceremony (publish docs/ci.md).
  if (todo("version")) {
    const ciMode = vibesConfigOrUndefined(root)?.publish.ciMode ?? "pr-version";
    const plan = planVersions(root);
    if (github && ciMode !== "pr-version")
      say(
        `version: skipped (ciMode is ${ciMode}; main versions on ${ciMode === "auto" ? "merge" : "workflow_dispatch"})`,
      );
    else if (plan.length === 0) say("version: nothing pending");
    else if (o.version === false)
      say(
        `version: skipped (pending: ${plan.map((v) => `${v.pkg.name} ${v.bump}`).join(", ")}; drop --skip-version to version them)`,
      );
    else for (const line of versionOrUndo(root, plan, { tag: !github })) say(`version: ${line}`);
    save({}, "version");
  }

  if (todo("pr") && local) {
    say("pr: no-op: local-only (no remote): no PR, the merge is local");
    save({}, "pr");
  }
  if (todo("pr"))
    save({ pr: prStep(root, branch, record.pinned, o.env, (l) => say(l), now) }, "pr");

  // GitHub mode: land it (CI, merge, the version PR, publish, finish), then `next`.
  let landed: LandResult | undefined;
  if (github && todo("land")) {
    landed = landPr(root, {
      env: o.env,
      now,
      start: { branch, pr: record.pr! },
      wait: o.wait,
      watch: o.watch,
      say: (l) => say(`land: ${l}`),
    });
    save({ mergeCommit: landed.mergeCommit }, "land");
  }

  if (local && todo("wait")) {
    say("wait: no-op: local-only (no remote): no CI to wait for; the gate ran here");
    save({}, "wait");
  }
  if (!github && todo("wait")) {
    // A resume after red CI: the fix committed since is pushed once (an identical head never is),
    // so the wait reads the run for the head that merges. The done line stays where it is.
    if (currentBranch(root) === branch) {
      const synced = syncBranch(root, branch);
      if (synced === "pushed") say("wait: pushed the branch's new commits, once");
      if (synced === "pulled") say("wait: fast-forwarded to the remote's head");
    }
    const pr = waitForChecks(root, branch, {
      env: o.env,
      ...o.wait,
      redHint: `the done commit stays on ${branch}: commit the fix and rerun the ceremony (it pushes once, then waits)`,
    });
    say(`wait: checks green on #${pr.number}`);
    save({ pr: pr.number }, "wait");
  }

  // The checkpoint, opt-in: this repo (or this run) wants to approve the merge.
  if (!github && mode === "checkpoint" && todo("finish"))
    return { branch, pr: record.pr, merged: false, checkpoint: true, steps };

  if (!github && todo("finish")) {
    const r = finish(root, {
      env: o.env,
      now,
      settleSeconds: o.wait?.settleSeconds,
      wait: o.wait,
      say: (l) => say(`finish: ${l}`),
    });
    save({ pr: r.pr, mergeCommit: r.mergeCommit }, "finish");
  }

  if (!github && todo("release")) {
    for (const line of releaseAfterMerge(root, { vars: o.env, say: () => {} }))
      say(`release:${line}`);
    save({}, "release");
  }

  let next: string | undefined;
  if (todo("next")) {
    if (record.next) {
      const opened = openBranch(root, record.next.name, record.next.what, now);
      next = opened.branch;
      // The done line came in with the PR; openBranch commits the new BRANCH OPEN first.
      if (record.pinned.length)
        for (const line of relinkAll(root, record.pinned, shell)) say(`relink: ${line}`);
      const remote = flowRemote(root);
      if (remote) git(root, ["push", "-q", remote, "HEAD", "--follow-tags"]);
      say(
        `next: ${next} opened; its BRANCH OPEN and relinks are its first commits${remote ? ", pushed" : ""}`,
      );
    } else say("next: no --next; main is clean (the done line came in with the PR)");
    save({}, "next");
  }

  const result: CeremonyResult = {
    branch,
    pr: record.pr,
    merged: true,
    checkpoint: false,
    ...(landed ? { landed } : {}),
    mergeCommit: record.mergeCommit,
    steps,
    next,
  };
  clearRecord(root);
  return result;
}

/**
 * `dirty-tree`, naming each dirty path by group and its claim. A declared package
 * (`vibes-flow working`) is left out: the merge's switch to `main` carries its files, and the
 * version step neither writes them (`refuseUnversionable`) nor undoes them (`versionOrUndo`).
 */
function refuseDirty(root: string): void {
  const dirty = undeclared(dirtyGroups(root));
  if (dirty.length > 0)
    throw new RefusalError(
      ["dirty-tree"],
      `commit with \`vibes-flow commit --plan\` (a whole-tree pass leaves declared packages out), then rerun:\n${formatDirty(dirty).join("\n")}`,
    );
}
