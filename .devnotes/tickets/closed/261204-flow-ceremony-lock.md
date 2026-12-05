---
title: "flow: a ceremony lock that commit, branch and ceremony respect"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

First in the burndown of [08-git-practices](../../projects/08-git-practices/README.md). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md).

## Why

Owner, 2026-12-04: "When a release is happening we need a way to know that so that commit
everything isn't triggered by a parallel agent during the ceremony. This kind of coordination is
necessary when doing release ceremonies or branch switching with hot branches. We like hot
branches and knowing when a release ceremony is happening is the missing piece."

The protocol exists only as prose: the ceremony writes `- RELEASE CEREMONY: <branch>, HH:MM` to
today's log, and work-loop `references/github-mode.md` (The release ceremony, step 1) tells any
agent that sees it to hold. `vibes-flow status` parses open ceremonies and holds
(`features/ceremony/state.ts`), but `vibes-flow commit --plan/--apply`, the engine under
commit-everything, never checks, and a low-tier commit agent never reads the log. Twice on
2026-12-04 a commit pass pushed to a shared branch seconds after another session's ceremony had
merged and deleted it; the first time the git-practices burndown (4a7663c, c4b2485) was stranded
off main and had to be re-applied (PR #133).

## Plan

1. **A lock while a ceremony runs.** `ceremony` (and `land`) take a lock in the git dir (per
   tree, never committed; `land` already keeps `.git/vibes-flow-land.json`) at the announce and
   release it at done or on failure. The lock names the branch, the process and the start time.
   A stale lock (its process gone) is reported and can be cleared; it is not honored forever.
2. **The commands that move the tree respect it.** `vibes-flow commit --plan/--apply`, `branch`
   and `ceremony` refuse while another process holds it:
   `refused (ceremony): RELEASE CEREMONY <branch> since HH:MM; your changes are safe uncommitted`.
   `--wait` blocks until it is released, then plans again on the branch the tree is on now. The
   ceremony's own commit pass is exempt. `vibes-flow status` shows the lock.
3. **The backstop.** `commit --apply` refuses to push to a branch whose PR is merged or whose
   remote branch is gone (the race before the lock existed, or across machines).
4. **The callers.** commit-everything treats `refused (ceremony)` as wait and re-plan (`--wait`),
   not a red line; relays and workers commit through it, so they inherit it. work-loop
   github-mode's hold step points at the lock, and the prose rule stays for edits (the lock
   guards commits and branch moves, not file edits).

Open questions for the implementer to settle with evidence: the lock's home with linked worktrees
(each has its own git dir; a ceremony in the main tree should block commits there, not in an
unrelated worktree on another branch), what counts as "another process" when an agent runs the
ceremony and a commit pass in one session, and how `--wait` bounds its wait.

## Done when

- [x] A commit pass started during another process's ceremony is refused with the message above
      (flow test with a temp repo and a held lock); `--wait` commits after release, on the new
      branch.
- [x] `branch` and a second `ceremony` are refused during a ceremony; the ceremony's own commit
      pass is not.
- [x] A stale lock is reported by `status` and cleared without hand edits.
- [x] `commit --apply` refuses a push to a merged or deleted branch (test with the stub `gh`).
- [x] commit-everything, work-loop github-mode and `flow/docs/run.md` updated.

## Log

- 2026-12-04: filed from the owner's call above; first in the burndown.
- 2026-12-04: built (opus). `src/features/ceremony/lock.ts` (`withLock` for ceremony and land,
  `respectLock` for commit and branch), `src/features/commit/push-guard.ts` (the backstop),
  `tests/features/ceremony/lock.test.ts`. The open questions: the lock is per worktree
  (`git rev-parse --git-path`), since git keeps a branch in one worktree and the race is within one
  tree; "another process" is any pid but the holder's, so a session's own second process is
  refused too and only the ceremony's in-process commits and branch are its own; `--wait` has no
  clock, the holder's bounded waits bound it, and a dead holder is stale and released. Beyond the
  plan: `--apply` refuses a plan made on another branch (a plan from before the ceremony) and, in
  GitHub mode, a push to `main`; `--wait` goes with `--plan` only (an old plan is stale after a
  ceremony anyway).
- 2026-12-04: closed, completed: every done-when box ticked; landed with the burndown (flow 0.12).
