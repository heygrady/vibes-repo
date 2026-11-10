import type { Link } from "@heygrady/repo-doctor";
import { crossRepoLinks } from "./links.ts";
import { openState } from "./features/ceremony/state.ts";
import { readEvents, type LogEvent } from "./features/ceremony/log.ts";
import { progressLines } from "./features/ceremony/progress.ts";
import { readRecord } from "./features/ceremony/resume.ts";
import { blockers, type FlowFacts, nextStep } from "./features/finish/next-step.ts";
import { readPr, type PrFacts } from "./features/finish/pr.ts";
import { staleBranches, type StaleBranch } from "./features/finish/stale.ts";
import type { Refusal } from "./features/finish/refusals.ts";
import {
  carriedDoneLine,
  type DirtyGroup,
  dirtyGroups,
  formatDirty,
} from "./features/finish/dirty.ts";
import { aheadOfMain, currentBranch, hasUpstream, tryGit, unpushedCount } from "./git.ts";

export interface StatusReport {
  readonly branch: string | null;
  readonly upstream: boolean;
  readonly dirty: number;
  /** The dirty paths by commit group, with the open tickets that name them. */
  readonly dirtyPaths: readonly DirtyGroup[];
  /** On main: the day file carrying only the done line (expected; the next branch carries it). */
  readonly carried: string | null;
  readonly unpushed: number;
  readonly openBranches: readonly LogEvent[];
  readonly openCeremonies: readonly LogEvent[];
  readonly holds: readonly LogEvent[];
  /** BRANCH OPEN lines whose branch merged without a done line. */
  readonly stale: readonly StaleBranch[];
  readonly pr: PrFacts;
  readonly reusedBranch: boolean;
  readonly links: { readonly linked: readonly Link[]; readonly pinned: number };
  /** The open ceremony's record: its branch and the steps done (`.git/vibes-flow-ceremony.json`). */
  readonly ceremony: {
    readonly branch: string;
    readonly done: readonly string[];
    /** `auto`: GitHub auto-merge is armed; `manual`: the CI wait and `--merge`, with `why`. */
    readonly merge?: "auto" | "manual";
    readonly why?: string;
  } | null;
  /** What a merge would be refused for right now; empty means it could go. */
  readonly blockers: readonly Refusal[];
  readonly next: string;
}

export interface StatusOptions {
  /** The environment gh runs in; tests put a stub first on PATH. */
  readonly env?: NodeJS.ProcessEnv;
}

/** Read the state of the work in `root`. Touches nothing. */
export function status(root: string, options: StatusOptions = {}): StatusReport {
  const branch = currentBranch(root);
  const log = openState(readEvents(root));
  const onFeature = branch !== undefined && branch !== "main";
  const pr: PrFacts = onFeature ? readPr(root, branch, options.env) : { state: "none" };
  const ahead = aheadOfMain(root);
  // A merged PR whose head is this commit is this branch's own, even before `origin/main` is fetched
  // (GitHub merged it on green); new commits past it mean the name is being reused.
  const reusedBranch =
    pr.state === "merged" &&
    (pr.head ? tryGit(root, ["rev-parse", "HEAD"]) !== pr.head : (ahead ?? 0) > 0);
  const all = crossRepoLinks(root);
  const record = readRecord(root);
  const linked = all.filter((l) => l.state === "linked");
  const dirtyPaths = dirtyGroups(root);
  const facts: FlowFacts = {
    branch,
    dirty: dirtyPaths.reduce((n, g) => n + g.paths.length, 0),
    unpushed: unpushedCount(root),
    pr,
    reusedBranch,
    holds: log.holds.length,
    ceremonies: log.ceremonies.length,
    linked: linked.length,
    armed: record?.merge === "auto" && record.branch === branch,
  };
  return {
    branch: branch ?? null,
    upstream: hasUpstream(root),
    dirty: facts.dirty,
    dirtyPaths,
    carried: carriedDoneLine(root) ?? null,
    unpushed: facts.unpushed,
    openBranches: log.branches,
    openCeremonies: log.ceremonies,
    holds: log.holds,
    stale: staleBranches(root, log.branches, branch, options.env),
    pr,
    reusedBranch,
    links: { linked, pinned: all.length - linked.length },
    ceremony: record
      ? {
          branch: record.branch,
          done: record.done,
          ...(record.merge ? { merge: record.merge } : {}),
          ...(record.why ? { why: record.why } : {}),
        }
      : null,
    blockers: blockers(facts),
    next: nextStep(facts),
  };
}

const where = (e: LogEvent): string => `${e.date}${e.time ? ` ${e.time}` : ""}`;

/** The report as lines for a person or an agent. */
export function formatStatus(r: StatusReport): string[] {
  const lines = [
    `branch: ${r.branch ?? "(detached)"}${r.branch && !r.upstream ? " (no upstream)" : ""}`,
    `tree: ${r.dirty} dirty, ${r.unpushed} unpushed`,
    ...formatDirty(r.dirtyPaths).map((l) => `dirty: ${l}`),
  ];
  if (r.carried)
    lines.push(
      `carried: ${r.carried}: the RELEASE CEREMONY done line (expected; the next vibes-flow branch carries it)`,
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
  lines.push(`holds: ${r.holds.length ? r.holds.map((h) => h.text).join("; ") : "none"}`);
  const pr = r.pr;
  const notes = [
    ...(pr.autoMerge ? ["auto-merge armed"] : []),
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
  if (r.ceremony)
    lines.push(
      `ceremony: ${r.ceremony.branch}`,
      ...progressLines(r.ceremony.done, "checkpoint", r.ceremony.merge, r.ceremony.why),
    );
  lines.push(`next: ${r.next}`);
  return lines;
}
