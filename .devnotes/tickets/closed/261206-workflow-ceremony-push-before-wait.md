---
title: "Ceremony: push an unpushed head before waiting on CI"
status: closed
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

In a repo with `publish.push: false`, commit passes do not push. A resumed ceremony then waited on
(and re-read) the old red CI run until someone pushed by hand. The ceremony's wait step should
check for an unpushed head and push it (to the shared hot branch) before it waits, so the run it
watches is the one for the head it is landing.

## Done when

- [x] `yarn vibes-flow ceremony` pushes an unpushed head before the CI wait, with a test.
- [x] Documented in the work-loop `references/github-mode.md`.

From the report `.devnotes/reports/261206-vibes-repo-work-loop-ci-day-wrapup.md`.

## Log

- 2026-12-06: folded into fix/ceremony-red-ci-resume. The CI wait (the landing's `ci` step, and
  the `wait` step outside GitHub mode) now brings the branch to one head with its remote first
  (`syncBranch`, flow `finish/sync.ts`): ahead is pushed once, behind is fast-forwarded, the same
  head is never pushed. Red CI no longer reverts the done commit, so a resume writes no second
  one. Tests in `land.test.ts` and `ceremony.test.ts`; flow `docs/run.md`.
