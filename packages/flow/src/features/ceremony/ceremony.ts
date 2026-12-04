import { applyVersions, planVersions, releaseAfterMerge, tagName } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { currentBranch, git, inLinkedWorktree, localTags, tryGit } from "../../git.ts";
import { dirtyGroups, formatDirty, undeclared } from "../finish/dirty.ts";
import { openBranch } from "../branch/open.ts";
import { finish } from "../finish/finish.ts";
import { waitForChecks, type WaitOptions } from "../finish/wait.ts";
import type { WatchOptions } from "../land/github.ts";
import { landPr, type LandResult } from "../land/land-pr.ts";
import { githubMode } from "../land/mode.ts";
import { relative } from "node:path";
import { appendLine, ceremonyLine, clockOf, readEvents } from "./log.ts";
import { withLock } from "./lock.ts";
import { hotLinks, pinAll, relinkAll } from "./pin.ts";
import type { CeremonyMode } from "./progress.ts";
import { prStep } from "./pr-step.ts";
import { type CeremonyRecord, clearRecord, readRecord, writeRecord } from "./resume.ts";
import { realShell, type Shell, tail } from "./shell.ts";
import { ceremonyOpen, openState } from "./state.ts";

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
  /** Outside GitHub mode: stop at the checkpoint (default), go on from it (`merge`), or nowhere. */
  readonly mode?: CeremonyMode;
  /** Outside GitHub mode: version what the changesets compute (default true); false is `--skip-version`. */
  readonly version?: boolean;
}

export interface CeremonyResult {
  readonly branch: string;
  readonly pr: number;
  /** False when it stopped at the checkpoint (outside GitHub mode: waits for `--merge`). */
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
 * The release ceremony (docs/run.md). In GitHub mode, after the PR it lands it
 * (`vibes-flow land`: CI, merge, the version PR CI opens, publish, finish) and cuts `next`; it
 * versions nothing itself, CI on `main` does. Outside GitHub mode it versions on the branch, waits
 * for CI and stops at the ready-to-merge checkpoint; `mode: "merge"` goes on from there,
 * `"through"` runs every step and merges itself. Each step is recorded in
 * `.git/vibes-flow-ceremony.json` when it succeeds; a refusal or failure stops with the record in
 * place and a rerun resumes at the step that stopped. A record from another branch is refused,
 * never overwritten. It holds the tree's lock while it runs (`lock.ts`): a second ceremony, a
 * commit pass or a branch move from another process is refused until it ends.
 */
export function ceremony(root: string, o: CeremonyOptions = {}): CeremonyResult {
  const branch = readRecord(root)?.branch ?? currentBranch(root);
  return withLock(root, "ceremony", branch, () => runCeremony(root, o));
}

function runCeremony(root: string, o: CeremonyOptions): CeremonyResult {
  const say = o.say ?? (() => {});
  const shell = o.shell ?? realShell(o.env);
  const now = o.now ?? new Date();
  const here = currentBranch(root);
  const github = githubMode(root);
  const mode = o.mode ?? "checkpoint";
  // Before anything is read or written: outside GitHub mode the ceremony versions on the branch
  // and tags, and tags belong to every worktree of the repo, not to this one.
  if (!github && inLinkedWorktree(root)) throw new RefusalError(["worktree"]);
  let record = readRecord(root);
  if (!github && mode === "merge" && !record?.done.includes("wait"))
    throw new RefusalError(
      ["ceremony-state"],
      "not at its ready-to-merge checkpoint: run `vibes-flow ceremony` first; it stops there",
    );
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
  if (!merged()) refuseDirty(root, github);
  if (!github && o.version !== false && !merged() && todo("version")) refuseTakenTags(root);
  if (todo("announce")) {
    const holds = openState(readEvents(root)).holds;
    if (holds.length > 0) throw new RefusalError(["hold"], holds.map((h) => h.text).join("; "));
    if (!ceremonyOpen(openState(readEvents(root)), branch)) {
      const rel = relative(root, appendLine(root, ceremonyLine(branch, clockOf(now), 15), now));
      git(root, ["add", "--", rel]);
      git(root, [
        "commit",
        "-q",
        "-m",
        `docs(devnotes): announce the ${branch} release ceremony`,
        "--",
        rel,
      ]);
      say(`announce: RELEASE CEREMONY ${branch} written and committed`);
    } else say("announce: a RELEASE CEREMONY line is already open");
    save({}, "announce");
  }

  if (todo("clean")) {
    refuseDirty(root, github);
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
    for (const args of [["check"], ["test"]]) {
      const done = shell(root, "yarn", args);
      if (done.status !== 0)
        throw new RefusalError(
          ["gate-failed"],
          `yarn ${args.join(" ")}:\n${tail(done.output)}${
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
  // CI versions on main (the version PR) from the branch's commits; the PR body shows the plan.
  if (!github && todo("version")) {
    const plan = planVersions(root);
    if (plan.length === 0) say("version: nothing pending");
    else if (o.version === false)
      say(
        `version: skipped (pending: ${plan.map((v) => `${v.pkg.name} ${v.bump}`).join(", ")}; drop --skip-version to version them)`,
      );
    else for (const line of versionOrUndo(root, plan)) say(`version: ${line}`);
    save({}, "version");
  }

  if (todo("pr")) save({ pr: prStep(root, branch, record.pinned, o.env, (l) => say(l)) }, "pr");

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

  if (!github && todo("wait")) {
    const pr = waitForChecks(root, branch, { env: o.env, ...o.wait });
    say(`wait: checks green on #${pr.number}`);
    save({ pr: pr.number }, "wait");
  }

  // The checkpoint: the merge belongs to the session that holds the owner's approval.
  if (!github && mode === "checkpoint" && todo("finish"))
    return { branch, pr: record.pr!, merged: false, checkpoint: true, steps };

  if (!github && todo("finish")) {
    const r = finish(root, {
      env: o.env,
      now,
      settleSeconds: o.wait?.settleSeconds,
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
      // The done line came in with the PR; the new BRANCH OPEN is the first commit.
      if (opened.logFile) {
        const rel = relative(root, opened.logFile);
        git(root, ["add", "--", rel]);
        git(root, ["commit", "-q", "-m", `docs(devnotes): open ${next}`, "--", rel]);
      }
      if (record.pinned.length)
        for (const line of relinkAll(root, record.pinned, shell)) say(`relink: ${line}`);
      git(root, ["push", "-q", "origin", "HEAD", "--follow-tags"]);
      say(`next: ${next} opened; its BRANCH OPEN and relinks are its first commits, pushed`);
    } else say("next: no --next; main is clean (the done line came in with the PR)");
    save({}, "next");
  }

  const result: CeremonyResult = {
    branch,
    pr: record.pr!,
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
 * `dirty-tree`, naming each dirty path by group and its claim. In GitHub mode a declared package
 * (`vibes-flow working`) is left out: the landing carries it. Outside it the version step's undo
 * resets the tree, so every dirty file refuses.
 */
function refuseDirty(root: string, github: boolean): void {
  const dirty = github ? undeclared(dirtyGroups(root)) : dirtyGroups(root);
  if (dirty.length > 0)
    throw new RefusalError(
      ["dirty-tree"],
      `commit with \`vibes-flow commit --plan\` (a whole-tree pass leaves declared packages out), then rerun:\n${formatDirty(dirty).join("\n")}`,
    );
}

type Plan = ReturnType<typeof planVersions>;

/** `tags-taken`, naming each tag the plan would make that already exists, before anything is written. */
function refuseTakenTags(root: string): void {
  const taken = planVersions(root)
    .map((v) => tagName(v.pkg, v.to))
    .filter((tag) => tryGit(root, ["rev-parse", "-q", "--verify", `refs/tags/${tag}`]))
    .toSorted();
  if (taken.length > 0) throw new RefusalError(["tags-taken"], taken.join(", "));
}

/**
 * The version step, all or nothing: if it throws half way (a second package's tag exists, a
 * manifest will not write), the commits and tags it made are undone, exactly those: tags that were
 * not there before, and the branch put back on the commit it started from. The ceremony starts
 * this step with a clean tree (`clean`), so nothing of anyone's is lost.
 */
export function versionOrUndo(root: string, plan: Plan): string[] {
  const head = git(root, ["rev-parse", "HEAD"]);
  const tags = new Set(localTags(root));
  try {
    return applyVersions(root, plan);
  } catch (error) {
    for (const tag of localTags(root)) if (!tags.has(tag)) git(root, ["tag", "-d", tag]);
    git(root, ["reset", "-q", "--hard", head]);
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${why}\nthe version step was undone: no version commits or tags were left (${plan.length} package(s) planned)`,
    );
  }
}
