---
title: Review and align ceremonies: ciMode auto/manual support and stale ceremony-state auto-recovery
status: closed
track: workflow
created: 2026-12-27
updated: 2026-12-27
---

**Diagnosis:** Mixed ceremony assumptions ([project 11](../../projects/11-publish-alignment/README.md)).

1. `vibes-flow ceremony` in GitHub mode unconditionally runs `vibes-publish version` on the PR
   branch (assuming `pr-version`), even when `vibes.json` sets `publish.ciMode: "auto"` or
   `"manual"`.
2. A stale `.git/vibes-flow-ceremony.json` left behind after an earlier PR already merged on GitHub
   (hit live on 2026-12-27 with PR #298) refuses new ceremonies until deleted by hand.
3. Repos that want deliberate batched releases on `main` (e.g., `workflow_dispatch`-only, like
   `neat-js` ADR 0007) have no explicit `ciMode: "manual"` setting.

Owner (2026-12-27): "Great. Let's pour over this and get it dialed in."

## Done when

- [ ] `@heygrady/vibes-config` adds `"manual"` to `publish.ciMode` (`"pr-version" | "auto" | "manual"`).
- [ ] `vibes-publish ci` (`decideCi`) supports `"manual"`: on `push` to `main`, versions/publishes
  nothing (no-op unless `workflow_dispatch`); on `workflow_dispatch`, versions pending commits in
  one `[skip ci]` commit, builds, verifies, publishes, tags, pushes `HEAD` + tags, and creates
  GitHub Releases.
- [ ] `vibes-flow ceremony` checks `publish.ciMode`: in `"auto"` or `"manual"`, skips PR-branch
  versioning (leaving versioning to `main`).
- [ ] `vibes-flow` `openRecord` checks whether a mismatched `record.pr` is already `MERGED` or
  `CLOSED` on GitHub and auto-clears the stale `.git/vibes-flow-ceremony.json` (and
  `vibes-flow-land.json`) with a clear log line instead of refusing.
- [ ] Pure unit tests cover `ciMode: "manual"`, ceremony skipping version in `auto`/`manual`, and
  stale-record auto-cleanup.

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md) ceremony review.
- 2026-12-27: Added `ciMode: "manual"` to `vibes-config`, `ci-facts.ts`, `repo-doctor` (`release-dispatch`), updated `vibes-flow ceremony` to skip PR versioning in `auto`/`manual`, and updated `openRecord` to auto-clear stale ceremony/land records when the old PR is merged or closed (even if the local branch still exists). Closed (completed).
