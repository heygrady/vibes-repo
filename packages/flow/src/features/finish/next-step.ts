import { REFUSALS, type Refusal } from "./refusals.ts";
import type { PrFacts } from "./pr.ts";

/** The facts the next step and the merge blockers are read from. */
export interface FlowFacts {
  readonly branch?: string;
  readonly dirty: number;
  readonly unpushed: number;
  readonly pr: PrFacts;
  /** The branch has a merged PR and commits main lacks: the PR is a previous one. */
  readonly reusedBranch: boolean;
  readonly holds: number;
  readonly ceremonies: number;
  readonly linked: number;
  /** Local-only (no remote): no PR and nothing to push; the ceremony merges locally. */
  readonly local?: boolean;
}

/**
 * The refusals a merge would hit right now, most urgent first. Empty means it could go. A dirty
 * tree is not one: the merge takes only what is pushed, and the switch to `main` carries the
 * uncommitted files across (`to-main.ts`), refusing only where git would (`carry-conflict`).
 */
export function blockers(f: FlowFacts): Refusal[] {
  if (f.branch === undefined || f.branch === "main") return [REFUSALS["on-main"]];
  const out: Refusal[] = [];
  if (f.local) {
    if (f.holds > 0) out.push(REFUSALS.hold);
    if (f.linked > 0) out.push(REFUSALS.links);
    return out;
  }
  const open = f.pr.state.startsWith("open");
  if (!open) out.push(REFUSALS["no-pr"]);
  if (f.pr.state === "open-red") out.push(REFUSALS["red-ci"]);
  if (f.pr.state === "open-pending") out.push(REFUSALS["pending-ci"]);
  if (open && f.pr.draft) out.push(REFUSALS.draft);
  if (open && f.pr.mergeable === "CONFLICTING") out.push(REFUSALS["not-mergeable"]);
  if (f.holds > 0) out.push(REFUSALS.hold);
  if (f.linked > 0) out.push(REFUSALS.links);
  if (f.unpushed > 0) out.push(REFUSALS.unpushed);
  return out;
}

/** One sentence: what to do now. */
export function nextStep(f: FlowFacts): string {
  if (f.branch === undefined || f.branch === "main")
    return "on main: open a feature branch before any edit (work-loop, GitHub mode)";
  if (f.local) {
    if (f.dirty > 0) return `${f.dirty} dirty files: commit them (the commit-everything skill)`;
    if (f.holds > 0) return `${f.holds} open hold(s): fix the snag and clear the hold`;
    if (f.linked > 0) return `${f.linked} cross-repo link(s) are hot: pin them (repo-doctor links)`;
    return "local-only: run `vibes-flow ceremony` when the work is ready; it merges into main here";
  }
  const { state } = f.pr;
  if (f.pr.draft && state.startsWith("open"))
    return `PR #${f.pr.number} is a draft: mark it ready (gh pr ready ${f.pr.number}) when it is meant to land`;
  if (state === "open-red") return "CI is red: fix the cause on the branch and push";
  if (state === "open-pending") return "checks are running: wait for CI";
  // A merged PR comes first: a commit on its branch would be stranded; finish carries the files.
  if (state === "merged" && !f.reusedBranch)
    return `PR #${f.pr.number} is merged${f.pr.mergeCommit ? ` at ${f.pr.mergeCommit.slice(0, 7)}` : ""}: run \`vibes-flow finish\` (pull main, delete the branch; uncommitted files come along)`;
  if (f.dirty > 0) return `${f.dirty} dirty files: commit them (the commit-everything skill)`;
  if (f.unpushed > 0) return `${f.unpushed} unpushed commits: git push origin HEAD --follow-tags`;
  if (state === "merged")
    return `PR #${f.pr.number} on this branch name already merged and the branch has new commits: recycle the branch, then open a new one`;
  if (state === "closed")
    return `PR #${f.pr.number} was closed without merging: reopen it or open a new one`;
  if (state === "none")
    return "no PR yet: run `vibes-flow ceremony` when the work is ready to release";
  if (f.pr.mergeable === "CONFLICTING")
    return "the PR conflicts with main: merge origin/main into the branch and push";
  if (f.holds > 0) return `green, but ${f.holds} open hold(s): fix the snag and clear the hold`;
  if (f.linked > 0)
    return `green, but ${f.linked} cross-repo link(s) are hot: pin them (repo-doctor links)`;
  return "green, no holds: run `vibes-flow ceremony`";
}
