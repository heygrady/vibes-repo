/**
 * The typed refusals of the finish flow, as data. A command that refuses prints
 * `vibes-flow: refused (<id>): <message>. Fix: <fix>` and exits 1; `status` lists the ones
 * that would apply. Later passes raise them; this is their one home.
 */
export interface Refusal {
  readonly id: RefusalId;
  /** What is wrong. */
  readonly message: string;
  /** What to do about it. */
  readonly fix: string;
}

export type RefusalId =
  | "on-main"
  | "no-remote"
  | "no-pr"
  | "not-mergeable"
  | "draft"
  | "red-ci"
  | "pending-ci"
  | "hold"
  | "links"
  | "dirty-tree"
  | "unpushed"
  | "admin"
  | "branch-exists"
  | "branch-open"
  | "no-hold"
  | "gate-failed"
  | "ci-timeout"
  | "pin-failed"
  | "ceremony-state"
  | "workflow-failed"
  | "plan-invalid"
  | "mid-merge"
  | "worktree"
  | "tags-taken"
  | "ceremony"
  | "branch-gone"
  | "carry-conflict";

export const REFUSALS: Readonly<Record<RefusalId, Refusal>> = {
  "on-main": {
    id: "on-main",
    message: "the tree is on main (or a detached HEAD); main only moves by a merged PR",
    fix: 'open a feature branch: vibes-flow branch <type>/<slug> "<what>"',
  },
  "no-pr": {
    id: "no-pr",
    message: "this branch has no open pull request",
    fix: "run vibes-flow ceremony, which pushes the branch and opens the PR",
  },
  "not-mergeable": {
    id: "not-mergeable",
    message: "GitHub says the PR cannot merge cleanly (conflicts with main)",
    fix: "merge origin/main into the branch, resolve, commit and push; never force-push",
  },
  draft: {
    id: "draft",
    message: "the PR is a draft; drafts never merge",
    fix: "when it is meant to land, mark it ready (gh pr ready <n>), then rerun",
  },
  "red-ci": {
    id: "red-ci",
    message: "a required check is red; red CI blocks the merge",
    fix: "fix the cause on the branch and commit, then rerun the command that stopped (it pushes once and waits; a re-run of the failed job is waited on too); the merge goes ahead when the checks are green",
  },
  "pending-ci": {
    id: "pending-ci",
    message: "checks are still running",
    fix: "wait for CI; rerun when the checks finish",
  },
  hold: {
    id: "hold",
    message: "a HOLD line in today's log is open; a known snag blocks the merge",
    fix: 'fix the snag, then vibes-flow unhold "<snag>" (or add a HOLD cleared line)',
  },
  links: {
    id: "links",
    message: "a cross-repo link is still hot; links never land on main",
    fix: "pin it: yarn repo-doctor links, then yarn repo-doctor pin <name>",
  },
  "dirty-tree": {
    id: "dirty-tree",
    message: "the tree has uncommitted changes",
    fix: "commit them (the commit-everything skill) and run again",
  },
  unpushed: {
    id: "unpushed",
    message: "commits on this branch are not on origin",
    fix: "git push origin HEAD --follow-tags",
  },
  "branch-open": {
    id: "branch-open",
    message: "another hot branch is already open (named below); it has not landed",
    fix: "switch to it and commit there (agents share one hot branch), or rerun with --force for a deliberate second branch",
  },
  "branch-exists": {
    id: "branch-exists",
    message: "a branch with that name already exists locally",
    fix: "pick another <type>/<slug>, or switch to the existing branch by hand if it is yours",
  },
  "no-hold": {
    id: "no-hold",
    message: "no one open hold has that snag text or starts with it",
    fix: "pass the snag text, or enough of its start to pick one hold (the open holds are listed)",
  },
  "gate-failed": {
    id: "gate-failed",
    message: "yarn check or yarn test failed; a red tree is not released",
    fix: "fix the failure on the branch (the output above), commit, and rerun vibes-flow ceremony to resume",
  },
  "ci-timeout": {
    id: "ci-timeout",
    message: "the checks or workflow runs did not finish in time",
    fix: "look at them on GitHub (the detail names what); rerun the same command to keep waiting",
  },
  "pin-failed": {
    id: "pin-failed",
    message: "a cross-repo link could not be pinned",
    fix: "version the linked package in its own repo (publish skill), then rerun vibes-flow ceremony",
  },
  "workflow-failed": {
    id: "workflow-failed",
    message:
      "the release workflow's run on main failed (it opens the version PR, tags and publishes)",
    fix: "read it (gh run view <id> --log-failed); a flake: gh run rerun <id> --failed, then rerun vibes-flow land; a real fault: fix it in a new PR",
  },
  "ceremony-state": {
    id: "ceremony-state",
    message: "the ceremony's record (.git/vibes-flow-ceremony.json) does not fit this run",
    fix: "run the command the detail names; delete the record only if that ceremony was abandoned",
  },
  "plan-invalid": {
    id: "plan-invalid",
    message: "the commit plan does not match the tree (a path changed or a group has no message)",
    fix: "run vibes-flow commit --plan again and write a message for every group",
  },
  "no-remote": {
    id: "no-remote",
    message:
      "the repo is in GitHub mode (vibes.json publish.prs) but git has no remote by the name publish.remote gives: main moves only by a merged PR, never by a local merge",
    fix: 'add the remote (git remote add <name> <url>), or leave GitHub mode for local-only: set vibes.json publish.remote to "none" and publish.prs to false',
  },
  "mid-merge": {
    id: "mid-merge",
    message: "git is in the middle of a merge, rebase or cherry-pick",
    fix: "finish or abort that operation by hand, then rerun",
  },
  worktree: {
    id: "worktree",
    message:
      "this is a linked worktree and the repo is not in GitHub mode: the ceremony would version on the branch and tag, and tags are shared by every worktree",
    fix: "land this branch from the main tree, or turn on GitHub mode (vibes.json publish.prs) so CI on main versions; in GitHub mode a worktree lands its own branch",
  },
  "tags-taken": {
    id: "tags-taken",
    message:
      "a version the ceremony would tag already has its tag (tags are shared by every worktree)",
    fix: "is that version released already? Pull the tags (git fetch --tags), drop the stale changeset, or bump past it; nothing was committed or tagged",
  },
  ceremony: {
    id: "ceremony",
    message: "a release ceremony is running in this tree (.git/vibes-flow-lock.json)",
    fix: "wait for it: vibes-flow commit --plan --wait plans again once it ends, on the branch the tree is on then",
  },
  "branch-gone": {
    id: "branch-gone",
    message:
      "this branch's PR is merged or its remote branch is gone: a push would strand these commits off main",
    fix: "nothing was committed; hand it back: the tree needs a live branch (vibes-flow status), then plan again",
  },
  "carry-conflict": {
    id: "carry-conflict",
    message:
      "git will not carry these uncommitted files to main: main changed them too since this branch began. The merge is done; the tree stays on the merged branch and nothing is lost",
    fix: "their owner (vibes-flow status names the ticket or the WORKING package) brings them across by hand, merging main's version; then rerun the same command, which resumes at finish",
  },
  admin: {
    id: "admin",
    message: "a merge was asked to bypass the rules (--admin); flow never does",
    fix: "make the PR green and unheld; there is no override",
  },
};

export function formatRefusal(r: Refusal): string {
  return `refused (${r.id}): ${r.message}. Fix: ${r.fix}`;
}
