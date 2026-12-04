---
title: "publish: create a GitHub Release per new tag; one ci.yml across repos"
status: open
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan items 6 and 8 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](261204-workflow-git-practices.md). Third in the burndown, after
[261204-publish-history-only-versioning](261204-publish-history-only-versioning.md) (both touch
`ci.ts`). Goal 2: GitHub Packages, tags, Actions and releases.

## Why

`vibes-publish ci` pushes `<folder>@<version>` tags (`publish/src/ci.ts` lines 95-110) but never
makes a GitHub Release, though `release.yml` already has `contents: write` and the changelog
section is already generated (`changelog.ts`). Separately, `ci.yml` runs `yarn build` in
vibes-repo but not in vibes-model or vibes-package: harmless until they gain a TS package.

## Plan

1. **Releases (item 6).** Right after pushing each tag, `gh release create <tag> --title <tag>
   --notes <that version's changelog section>`. Idempotent: skip when `gh release view <tag>`
   succeeds, matching `--tolerate-republish`, so a `workflow_dispatch` rerun is safe. Files:
   `publish/src/ci.ts`, `publish/src/changelog.ts`, `publish/tests/ci.test.ts`,
   `skills/publish/SKILL.md`.
2. **Same `ci.yml` (item 8).** Keep `ci.yml` structurally identical in vibes-repo, vibes-model and
   vibes-package: `yarn build` runs when the root `package.json` has a `build` script. Add a
   `repo-doctor` rule (`packages/repo-doctor/src/rules/`) that flags a `ci.yml` missing the build
   step when `build` is defined. Wire `VIBES_TEST_REPORT` in `vite.config.ts` where TS tests
   exist (seam 12).

## Done when

- [ ] Merging a version PR in vibes-repo, vibes-model and vibes-package creates a GitHub Release
      for every newly tagged TS and Python package, with its CHANGELOG notes.
- [ ] A manual `workflow_dispatch` rerun creates no duplicate (test in `ci.test.ts`).
- [ ] `repo-doctor` flags a missing `build` step in `ci.yml` whenever root `package.json` defines
      `build`; the three repos pass.

## Log

- 2026-12-04: filed from plan items 6 and 8.
