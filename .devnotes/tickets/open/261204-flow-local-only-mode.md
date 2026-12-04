---
title: "flow: branch and ceremony work in a repo with no remote (publish.remote \"none\")"
status: open
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan item 4 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](261204-workflow-git-practices.md). Fourth in the new order (after the vibes upgrade), smaller. Goal 1:
local git practices and release branches without GitHub or PRs.

Relation to [261108-standards-local-repos-feature-branch](261108-standards-local-repos-feature-branch.md):
that ticket decided the policy (a feature-branch hot branch in every repo, even local-only) and
has a customer step, text-geometry cutting its first branch. This ticket makes `vibes-flow`
branch and ceremony actually work with `publish.remote: "none"`; the old ticket's text-geometry
step then uses it. That ticket stays open.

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

- [ ] Integration tests in `packages/flow/tests/` pass in a temp repo with no remote and
      `publish.remote: "none"`, running `branch`, a commit, then `ceremony --next`.
- [ ] `finish` takes the ceremony lock and is refused while another process holds it (test).
- [ ] No hardcoded `"origin"` is left in `packages/flow/src`.
- [ ] The docs (`flow/docs/run.md`, work-loop `hot-branch.md`) say what local-only does.

## Log

- 2026-12-04: filed from plan item 4. Related, kept open:
  [261108-standards-local-repos-feature-branch](261108-standards-local-repos-feature-branch.md).
- 2026-12-04: kept but smaller (owner): remote none through `branch` and `ceremony`, plus the `finish` lock. Third in the new order.
