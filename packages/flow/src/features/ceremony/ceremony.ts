import { applyVersions, planVersions, releaseAfterMerge } from "@heygrady/publish";
import { RefusalError } from "../../errors.ts";
import { currentBranch, git } from "../../git.ts";
import { dirtyGroups, formatDirty } from "../finish/dirty.ts";
import { openBranch } from "../branch/open.ts";
import { finish } from "../finish/finish.ts";
import { land } from "../finish/land.ts";
import { type PrFacts, readPr } from "../finish/pr.ts";
import { waitForChecks, type WaitOptions } from "../finish/wait.ts";
import { armAutoMerge, armedNext, tryArm } from "./auto-merge.ts";
import { appendLine, ceremonyLine, clockOf, LOG_DIR, dayOf, readEvents } from "./log.ts";
import { hotLinks, pinAll, relinkAll } from "./pin.ts";
import type { CeremonyMode, MergePath } from "./progress.ts";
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
  /** Where to stop: armed or at the checkpoint (default), from the checkpoint (`merge`), or nowhere. */
  readonly mode?: CeremonyMode;
  /** Refuse (`armed`) rather than stop when auto-merge is armed and GitHub has not merged yet. */
  readonly requireMerged?: boolean;
  /** Version what the changesets compute (default true); false is `--skip-version`. */
  readonly version?: boolean;
}

export interface CeremonyResult {
  readonly branch: string;
  readonly pr: number;
  /** False when it stopped: armed (GitHub merges on green) or at the checkpoint (waits for `--merge`). */
  readonly merged: boolean;
  readonly checkpoint: boolean;
  /** Auto-merge is armed and GitHub has not merged yet. */
  readonly armed: boolean;
  /** How the PR merged or will: GitHub's auto-merge, or the CI wait and `--merge`. */
  readonly path?: MergePath;
  readonly mergeCommit?: string;
  /** The steps this run did, in order (a resumed run lists only the rest). */
  readonly steps: readonly string[];
  readonly next?: string;
}

/**
 * The release ceremony (docs/run.md). After the PR it arms GitHub auto-merge and stops; a rerun
 * once GitHub has merged pulls `main`, cleans up, releases and cuts `next`. When auto-merge cannot
 * be armed (opted out, no required check, gh refuses) it says why and falls back to the CI wait and
 * the ready-to-merge checkpoint; `mode: "merge"` goes on from there, `"through"` runs every step
 * and merges itself. Each step is recorded in `.git/vibes-flow-ceremony.json`
 * when it succeeds; a refusal or failure stops with the record in place and a rerun resumes at the
 * step that stopped. A record from another branch is refused, never overwritten.
 */
export function ceremony(root: string, o: CeremonyOptions = {}): CeremonyResult {
  const say = o.say ?? (() => {});
  const shell = o.shell ?? realShell(o.env);
  const now = o.now ?? new Date();
  const here = currentBranch(root);
  const mode = o.mode ?? "checkpoint";
  let record = readRecord(root);
  if (mode === "merge" && !record?.done.includes("wait") && record?.merge !== "auto")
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

  // Every refusal that needs no network comes before anything is written or committed, on a
  // resume too (until the merge: after it the tree is main's, with the carried done line).
  if (todo("finish")) refuseDirty(root);
  if (todo("announce")) {
    const holds = openState(readEvents(root)).holds;
    if (holds.length > 0) throw new RefusalError(["hold"], holds.map((h) => h.text).join("; "));
    if (!ceremonyOpen(openState(readEvents(root)), branch)) {
      appendLine(root, ceremonyLine(branch, clockOf(now), 15), now);
      const rel = `${LOG_DIR}/${dayOf(now)}.md`;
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
  // the old pins (football-scans embeddings@0.1.0 held rig-core@0.3.0 that way).
  if (todo("version")) {
    const plan = planVersions(root);
    if (plan.length === 0) say("version: nothing pending");
    else if (o.version === false)
      say(
        `version: skipped (pending: ${plan.map((v) => `${v.pkg.name} ${v.bump}`).join(", ")}; drop --skip-version to version them)`,
      );
    else for (const line of applyVersions(root, plan)) say(`version: ${line}`);
    save({}, "version");
  }

  if (todo("pr")) save({ pr: prStep(root, branch, record.pinned, o.env, (l) => say(l)) }, "pr");

  // After the PR: arm GitHub auto-merge, or say why not and fall back to the wait and checkpoint.
  if (record.merge === undefined && todo("wait")) {
    const armed = mode === "through" ? { ok: false, why: "" } : tryArm(root, record.pr!, o.env);
    if (armed.ok) {
      say(`arm: auto-merge armed on PR #${record.pr}; GitHub merges it when the checks pass`);
      save({ merge: "auto" }, "arm");
    } else {
      if (armed.why)
        say(`arm: not armed, ${armed.why}; falling back to the CI wait and the --merge checkpoint`);
      save({ merge: "manual", ...(armed.why ? { why: armed.why } : {}) });
    }
  }

  // Armed: GitHub merges on green. Read the PR once; merged lands, anything else stops or refuses.
  let landing: PrFacts | undefined;
  if (record.merge === "auto" && todo("finish")) {
    const pr = readPr(root, branch, o.env);
    const state = armedNext(pr);
    if (state === "red")
      throw new RefusalError(
        ["red-ci"],
        `failing: ${(pr.failing ?? []).join(", ")}; GitHub will not merge it. Push the fix: auto-merge stays armed`,
      );
    if (state === "unknown") throw new Error(`cannot read the PR: ${pr.error}`);
    if (state === "closed")
      throw new Error(`the PR for ${branch} is ${pr.state}, not open or merged`);
    // Turned off on GitHub meanwhile (by hand for a snag, or by GitHub): arm again, unless held.
    let rearmed = true;
    if (state === "waiting" && pr.autoMerge === false) {
      const holds = openState(readEvents(root)).holds;
      if (holds.length > 0) throw new RefusalError(["hold"], holds.map((h) => h.text).join("; "));
      const again = armAutoMerge(root, record.pr!, o.env);
      if (again.ok) say(`arm: auto-merge was off on PR #${record.pr}; armed again`);
      else {
        say(`arm: cannot arm again, ${again.why}; falling back to the CI wait and --merge`);
        save({ merge: "manual", why: again.why, done: record.done.filter((d) => d !== "arm") });
        rearmed = false;
      }
    }
    if (state === "land") landing = pr;
    else if (rearmed) {
      if (o.requireMerged)
        throw new RefusalError(["armed"], `PR #${record.pr} is ${pr.state}, not merged yet`);
      return { branch, pr: record.pr!, merged: false, checkpoint: false, armed: true, steps };
    }
  }

  if (landing) {
    const r = land(
      root,
      branch,
      { number: landing.number ?? record.pr!, mergeCommit: landing.mergeCommit },
      { env: o.env, now, say: (l) => say(`finish: ${l}`) },
    );
    save({ mergeCommit: r.mergeCommit }, "finish");
  }

  if (record.merge !== "auto" && todo("wait")) {
    const pr = waitForChecks(root, branch, { env: o.env, ...o.wait });
    say(`wait: checks green on #${pr.number}`);
    save({ pr: pr.number }, "wait");
  }

  // The checkpoint: the merge belongs to the session that holds the owner's approval.
  if (mode === "checkpoint" && todo("finish"))
    return { branch, pr: record.pr!, merged: false, checkpoint: true, armed: false, steps };

  if (todo("finish")) {
    const r = finish(root, { env: o.env, now, say: (l) => say(`finish: ${l}`) });
    save({ pr: r.pr, mergeCommit: r.mergeCommit }, "finish");
  }

  if (todo("release")) {
    for (const line of releaseAfterMerge(root, { vars: o.env, say: () => {} }))
      say(`release:${line}`);
    save({}, "release");
  }

  let next: string | undefined;
  if (todo("next")) {
    if (record.next) {
      const opened = openBranch(root, record.next.name, record.next.what, now);
      next = opened.branch;
      // The done line (carried from main) and the new BRANCH OPEN are the first commit.
      const rel = `${LOG_DIR}/${dayOf(now)}.md`;
      git(root, ["add", "--", rel]);
      git(root, ["commit", "-q", "-m", `docs(devnotes): close ${branch}, open ${next}`, "--", rel]);
      if (record.pinned.length)
        for (const line of relinkAll(root, record.pinned, shell)) say(`relink: ${line}`);
      git(root, ["push", "-q", "origin", "HEAD", "--follow-tags"]);
      say(`next: ${next} opened; the done line and relinks are its first commits, pushed`);
    } else
      say(
        "next: no --next; the done line is uncommitted on main, and the next `vibes-flow branch` carries it",
      );
    save({}, "next");
  }

  const result: CeremonyResult = {
    branch,
    pr: record.pr!,
    merged: true,
    checkpoint: false,
    armed: false,
    path: record.merge === "auto" ? "auto" : "manual",
    mergeCommit: record.mergeCommit,
    steps,
    next,
  };
  clearRecord(root);
  return result;
}

/** `dirty-tree`, naming each dirty path by group and the open ticket that mentions it. */
function refuseDirty(root: string): void {
  const dirty = dirtyGroups(root);
  if (dirty.length > 0)
    throw new RefusalError(
      ["dirty-tree"],
      `commit with \`vibes-flow commit --plan\`, then rerun:\n${formatDirty(dirty).join("\n")}`,
    );
}
