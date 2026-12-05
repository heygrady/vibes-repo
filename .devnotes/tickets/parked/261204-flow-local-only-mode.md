---
title: "flow: branch and ceremony work in a repo with no remote (publish.remote \"none\")"
status: parked
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Reopen: a repo with no remote exists to take the customer run (vibes-package is on GitHub now; sklearn-emeans is the candidate).

Plan item 4 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Fourth in the new order (after the vibes upgrade), smaller. Goal 1:
local git practices and release branches without GitHub or PRs.

Folded in: [261108-standards-local-repos-feature-branch](../closed/261108-standards-local-repos-feature-branch.md)
(closed into this one, 2026-12-04, owner). It decided the policy (a feature-branch hot branch in
every repo, even local-only; the pre-push guard enforces it). This ticket makes `vibes-flow`
branch and ceremony actually work with `publish.remote: "none"`, so a local-only repo can follow
that policy. Its text-geometry customer step is moot (text-geometry is now vibes-repo-example, on
GitHub); the local-only repos in `docs/adopting.md` are vibes-package and sklearn-emeans.

## Why

`vibes-flow branch` (`open.ts` lines 43-46) always runs `git fetch origin`, cuts from
`origin/main` and pushes. `ceremony` (`ceremony.ts` lines 174-230) always opens a PR, waits for
GitHub checks, merges through `gh` and pushes. `"origin"` is hardcoded in 11 files and ignores
`publish.remote`, unlike `publish/src/release-facts.ts`. Only `vibes-publish release` merges
locally today.

## Plan

1. One remote helper in `packages/flow` (`git.ts`) reading `vibes.json` `publish.remote`; replace
   the hardcoded `"origin"` in `open.ts`, `to-main.ts`, `done-commit.ts`, `pr-step.ts`,
   `plan.ts`, `ceremony.ts`, `pr.ts`, `stale.ts`, `land-pr.ts`, `finish.ts`, `land.ts`.
2. `openBranch`: with `publish.remote` `"none"` or no such remote, cut `<type>/<slug>` from local
   `main`, no fetch or push.
3. `ceremony()`: with no remote, run announce, clean, pin, gate, version, local `--no-ff` merge
   into `main`, tag, delete the branch, next; delegate the merge, tag and cleanup to
   `vibes-publish release`, not `prStep` and `finish`.

## Owner decision, 2026-12-04

Stays, smaller: wire `publish.remote: "none"` through `branch` and `ceremony`, and `finish` takes
the ceremony lock (a gap [261204-flow-ceremony-lock](../closed/261204-flow-ceremony-lock.md)
left).

## Done when

- [x] Integration tests in `packages/flow/tests/` pass in a temp repo with no remote and
      `publish.remote: "none"`, running `branch`, a commit, then `ceremony --next`.
- [x] `finish` takes the ceremony lock and is refused while another process holds it (test).
- [x] No hardcoded `"origin"` is left in `packages/flow/src` (its one home is the default in
      `git.ts` `configuredRemote`).
- [ ] Parked: the customer run waits for a repo with no remote. A local-only customer (vibes-package or sklearn-emeans) cuts a `<type>/<slug>` branch with
      `vibes-flow branch` and merges it back with `--no-ff`; its `.githooks/pre-push` is installed
      (the pkg-doctor `hooks` rule is quiet); the Customers table's Mode column says so.
- [x] The docs (`flow/docs/run.md`, work-loop `hot-branch.md`) say what local-only does.

## Log

- 2026-12-04: filed from plan item 4. Related, kept open:
  [261108-standards-local-repos-feature-branch](261108-standards-local-repos-feature-branch.md).
- 2026-12-04: kept but smaller (owner): remote none through `branch` and `ceremony`, plus the `finish` lock. Third in the new order.
- 2026-12-04: folded in [261108-standards-local-repos-feature-branch](../closed/261108-standards-local-repos-feature-branch.md) (closed; owner "Yes"): its policy is the premise here, its customer step is now the box above.
- 2026-12-04: built on feat/flow-local-only. `git.ts` `flowRemote`/`configuredRemote`/`mainRef`
  read `publish.remote` (local-only when `none` or no such git remote), replacing every
  hardcoded `"origin"`. `branch` cuts from local `main` (no fetch, no push); the ceremony keeps
  the non-GitHub path with `pr` and `wait` as no-ops and `finish` a local `--no-ff` merge
  (`to-main.ts` `mergeLocal`) with the done line `(local merge)`, `git branch -d`, release's
  GitHub stage a no-op; `finish` holds the lock. The version step's undo no longer runs
  `reset --hard`: `reset --soft` plus a restore of only the step's own paths
  (`ceremony/version-step.ts`), so the ceremony now starts over declared packages in every mode
  (a declared file the version step would write refuses `dirty-tree` first). Tests:
  `tests/features/ceremony/local.test.ts` (8). Left: the customer box.
- 2026-12-04: a missing remote no longer makes a GitHub-mode repo local-only (coordinator): local-only
  is `publish.remote: "none"`, or not GitHub mode and no such remote (`git.ts` `localOnly`); a
  GitHub-mode repo without its remote refuses `no-remote`, naming the fix. Tests in `open.test.ts`.
- 2026-12-04: only the customer box is left, parked: it waits for a repo with no remote (vibes-package is on GitHub now). Ticket stays open as a follow-up; the git-practices parent is closed.
- 2026-12-04: parked (triage 2): every box left is parked on a condition, no work is waiting. Reopen: a repo with no remote exists to take the customer run (vibes-package is on GitHub now; sklearn-emeans is the candidate).
