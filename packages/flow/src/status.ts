import type { Link } from "@heygrady/repo-doctor";
import { crossRepoLinks } from "./links.ts";
import { openState } from "./features/ceremony/state.ts";
import { lockLabel, type LockState, readLock } from "./features/ceremony/lock.ts";
import { readEvents, type LogEvent } from "./features/ceremony/log.ts";
import { progressLines } from "./features/ceremony/progress.ts";
import { readRecord } from "./features/ceremony/resume.ts";
import { defaultMode, githubMode } from "./features/land/mode.ts";
import { type LandRecord, readLandRecord } from "./features/land/record.ts";
import { landProgress } from "./features/land/steps.ts";
import { blockers, type FlowFacts, nextStep } from "./features/finish/next-step.ts";
import { readPr, type PrFacts } from "./features/finish/pr.ts";
import { staleBranches, type StaleBranch } from "./features/finish/stale.ts";
import type { Refusal } from "./features/finish/refusals.ts";
import {
  carriedDoneLine,
  type DirtyGroup,
  dirtyGroups,
  formatDirty,
  undeclared,
} from "./features/finish/dirty.ts";
import { formatWorking, liveWorking, type Working } from "./features/working/working.ts";
import {
  aheadOfMain,
  currentBranch,
  localOnly,
  hasUpstream,
  tryGit,
  unpushedCount,
  withGitMemo,
} from "./git.ts";

export interface StatusReport {
  readonly branch: string | null;
  readonly upstream: boolean;
  /** Dirty paths outside the packages someone declared work in (`working`). */
  readonly dirty: number;
  /** The dirty paths by commit group, with the open tickets that name them. */
  readonly dirtyPaths: readonly DirtyGroup[];
  /** On main: a day file holding only a done line left uncommitted by an older vibes-flow (the next branch carries it). */
  readonly carried: string | null;
  readonly unpushed: number;
  readonly openBranches: readonly LogEvent[];
  readonly openCeremonies: readonly LogEvent[];
  readonly holds: readonly LogEvent[];
  /** Live `vibes-flow working` declarations: who is working in which package, until when. */
  readonly working: readonly Working[];
  /** BRANCH OPEN lines whose branch merged without a done line. */
  readonly stale: readonly StaleBranch[];
  readonly pr: PrFacts;
  readonly reusedBranch: boolean;
  readonly links: { readonly linked: readonly Link[]; readonly pinned: number };
  /** The open ceremony's record: its branch and the steps done (`.git/vibes-flow-ceremony.json`). */
  readonly ceremony: { readonly branch: string; readonly done: readonly string[] } | null;
  /** The lock a running ceremony or landing holds on this tree (`.git/vibes-flow-lock.json`); `stale` when its process is gone. */
  readonly lock: LockState | null;
  /** An open landing (`vibes-flow land`, `.git/vibes-flow-land.json`): how far it got. */
  readonly landing: LandRecord | null;
  /** GitHub mode (`vibes.json` `publish.prs`): the ceremony lands with `vibes-flow land`. */
  readonly github: boolean;
  /** Outside GitHub mode: where the ceremony goes by default (`publish.checkpoint`). */
  readonly ceremonyMode: "through" | "checkpoint";
  /** Local-only (no remote, `publish.remote: "none"`): no PR, no push; the merge is local. */
  readonly local: boolean;
  /** What a merge would be refused for right now; empty means it could go. */
  readonly blockers: readonly Refusal[];
  readonly next: string;
}

export interface StatusOptions {
  /** The environment gh runs in; tests put a stub first on PATH. */
  readonly env?: NodeJS.ProcessEnv;
  /** The clock a declaration's `until` is read against (tests pin it); default now. */
  readonly now?: Date;
}

/** Read the state of the work in `root`. Touches nothing. */
export function status(root: string, options: StatusOptions = {}): StatusReport {
  return withGitMemo(() => readStatus(root, options));
}

function readStatus(root: string, options: StatusOptions): StatusReport {
  const branch = currentBranch(root);
  const log = openState(readEvents(root));
  const onFeature = branch !== undefined && branch !== "main";
  const local = localOnly(root);
  const pr: PrFacts = onFeature && !local ? readPr(root, branch, options.env) : { state: "none" };
  const ahead = aheadOfMain(root);
  // A merged PR whose head is this commit is this branch's own, even before `<remote>/main` is fetched
  // (GitHub merged it on green); new commits past it mean the name is being reused.
  const reusedBranch =
    pr.state === "merged" &&
    (pr.head ? tryGit(root, ["rev-parse", "HEAD"]) !== pr.head : (ahead ?? 0) > 0);
  const all = crossRepoLinks(root);
  const record = readRecord(root);
  const linked = all.filter((l) => l.state === "linked");
  const now = options.now ?? new Date();
  const carried = carriedDoneLine(root, branch);
  const dirtyPaths = dirtyGroups(root, now, () => carried);
  const facts: FlowFacts = {
    branch,
    dirty: undeclared(dirtyPaths).reduce((n, g) => n + g.paths.length, 0),
    unpushed: unpushedCount(root),
    pr,
    reusedBranch,
    holds: log.holds.length,
    ceremonies: log.ceremonies.length,
    linked: linked.length,
    local,
  };
  const landing = readLandRecord(root) ?? null;
  const lock = readLock(root) ?? null;
  return {
    branch: branch ?? null,
    upstream: hasUpstream(root),
    dirty: facts.dirty,
    dirtyPaths,
    carried: carried ?? null,
    unpushed: facts.unpushed,
    openBranches: log.branches,
    openCeremonies: log.ceremonies,
    holds: log.holds,
    working: liveWorking(root, now),
    stale: local ? [] : staleBranches(root, log.branches, branch, options.env),
    pr,
    reusedBranch,
    links: { linked, pinned: all.length - linked.length },
    ceremony: record ? { branch: record.branch, done: record.done } : null,
    lock,
    landing,
    github: githubMode(root),
    ceremonyMode: defaultMode(root),
    local,
    blockers: blockers(facts),
    next:
      lock && !lock.stale
        ? `${lockLabel(lock)} is running (pid ${lock.pid}): hold; a commit pass waits for it with \`vibes-flow commit --plan --wait\``
        : landing
          ? `a landing is open for ${landing.branch ?? "the version PR"}${landing.pr ? ` (PR #${landing.pr})` : ""}: \`vibes-flow ${record ? "ceremony" : "land"}\` resumes it`
          : nextStep(facts),
  };
}

const declared = (r: StatusReport): number =>
  r.dirtyPaths.filter((g) => g.working).reduce((n, g) => n + g.paths.length, 0);

const where = (e: LogEvent): string => `${e.date}${e.time ? ` ${e.time}` : ""}`;

/** The report as lines for a person or an agent; `now` decides whether an `until` shows its date. */
export function formatStatus(r: StatusReport, now = new Date()): string[] {
  const lines = [
    `branch: ${r.branch ?? "(detached)"}${r.local ? " (local-only: no remote)" : r.branch && !r.upstream ? " (no upstream)" : ""}`,
    `tree: ${r.dirty} dirty${declared(r) ? ` (and ${declared(r)} in declared packages)` : ""}, ${r.unpushed} unpushed`,
    ...formatDirty(r.dirtyPaths, now).map((l) => `dirty: ${l}`),
  ];
  if (r.carried)
    lines.push(
      `carried: ${r.carried}: a RELEASE CEREMONY done line an older vibes-flow left on main (the next vibes-flow branch carries it)`,
    );
  const open = [
    ...r.openBranches.map((e) => `BRANCH OPEN ${e.text} (${where(e)})`),
    ...r.openCeremonies.map((e) => `RELEASE CEREMONY ${e.text} (${where(e)})`),
  ];
  lines.push(`log: ${open.length ? open.join("; ") : "no branch or ceremony open"}`);
  for (const s of r.stale)
    lines.push(
      `stale: ${s.branch} merged as PR #${s.pr} but its BRANCH OPEN is still open: ${s.fix}`,
    );
  if (r.working.length)
    lines.push(`working: ${r.working.map((w) => formatWorking(w, now)).join("; ")}`);
  lines.push(`holds: ${r.holds.length ? r.holds.map((h) => h.text).join("; ") : "none"}`);
  const pr = r.pr;
  const notes = [
    ...(pr.state === "merged" && pr.mergeCommit ? [`merged at ${pr.mergeCommit.slice(0, 7)}`] : []),
    ...(r.reusedBranch ? ["a previous PR on this branch name; new commits since"] : []),
  ];
  lines.push(
    `pr: ${pr.state}${pr.number ? ` #${pr.number}` : ""}${pr.url ? ` ${pr.url}` : ""}${notes.length ? ` (${notes.join("; ")})` : ""}${pr.error ? ` [${pr.error}]` : ""}`,
    ...(pr.failing ?? []).map((url) => `failing: ${url}`),
  );
  lines.push(
    `links: ${r.links.linked.length} hot${r.links.linked.length ? ` (${[...new Set(r.links.linked.map((l) => l.name))].join(", ")})` : ""}, ${r.links.pinned} pinned`,
  );
  if (r.lock)
    lines.push(
      r.lock.stale
        ? `lock: stale: ${lockLabel(r.lock)} (pid ${r.lock.pid} is gone); the next commit, branch or ceremony clears it`
        : `lock: ${lockLabel(r.lock)} (pid ${r.lock.pid}); commit and branch are refused until it ends`,
    );
  if (r.ceremony)
    lines.push(
      `ceremony: ${r.ceremony.branch}`,
      ...progressLines(r.ceremony.done, r.ceremonyMode, r.github, r.landing?.done),
    );
  else if (r.landing)
    lines.push(
      `landing: ${r.landing.branch ?? "the version PR"}${r.landing.pr ? ` (PR #${r.landing.pr})` : ""}`,
      ...landProgress(r.landing.done),
    );
  lines.push(`next: ${r.next}`);
  return lines;
}
