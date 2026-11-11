---
title: "vibes-repo tool tests leak mkdtemp folders into $TMPDIR (19 GB, 319k entries)"
status: open
track: standards
created: 2026-11-11
updated: 2026-11-11
---

Producer fix for [261111-standards-machine-disk-burndown](261111-standards-machine-disk-burndown.md)
(report: [261111-machine-disk-survey](../../reports/261111-machine-disk-survey.md)). `$TMPDIR` held
19.4 GB in 318,898 entries; the prefixes (`vibes-flow*`, `vibes-publish*`, `vibes-hooks*`,
`repo-doctor*`, `code-rules*`, `pkg-doctor*`, `new-repo*`, `storage*`, `secrets-bin*`) match these
helpers. A cleanup without the fix comes back in days. Not fixed here; found by grep for
`mkdtemp`, `mkdtempSync`, `tmpdir(`, `tempfile`.

## Leaking helpers (mkdtemp with no cleanup in the file)

- `packages/flow/tests/fixtures.ts` (`vibes-flow-`, `vibes-flow-remote-`, `vibes-flow-gh-`), the largest producer
- `packages/publish/tests/fixtures.ts` (`vibes-publish-`, `-remote-`, `-gh-`)
- `packages/repo-doctor/tests/fixtures.ts` (`repo-doctor-`, `repo-doctor-home-`)
- `packages/pkg-doctor/tests/fixtures.ts`, `packages/code-rules/tests/fixtures.ts`, `packages/git-hooks/tests/fixtures.ts`
- tests that call `mkdtempSync` directly without cleanup: `packages/flow/tests/features/ceremony/{log,pin}.test.ts`, `packages/repo-doctor/tests/{kind,brands/load}.test.ts`, `new-repo/create.test.ts`, `storage/check.test.ts`, `links/{ts-set,pin-latest,drift}.test.ts`, `packages/vibes-config/tests/config.test.ts`, `packages/git-hooks/tests/install.test.ts`, `packages/code-rules/tests/dependencies.test.ts`
- source code: `packages/flow/src/features/finish/create-pr.ts` (`vibes-flow-pr-`, writes the PR body and never removes the folder; runs for real, not only in tests)

Partly cleaned (check they cover every path): `packages/flow/src/features/commit/plan.ts`,
`packages/repo-doctor/src/new-repo/create.ts`, `packages/repo-doctor/tests/{register,workspaces,gh/protect,gh/secrets-bin,new-repo/command}.test.ts`,
`packages/flow/tests/{cli,features/commit/commit,features/ceremony/pr-body}.test.ts`.
`packages/pkg-doctor/src/deps/py-stdlib.ts` matches the grep but creates no folder.

Also in customers and vibes-model (not grepped here): `rig-reviewer-*` (rig-core) and Python
`tempfile`/`pytest-of-*` (233 MB).

## Change

One shared fixture shape per package: a `tmp()` helper that registers every folder it makes and an
`afterAll` (or `afterEach`) that removes them; fixtures that return a root register it. Fix `create-pr.ts`
to remove its folder in a `finally`. A check in the tier (a test run that leaves the `$TMPDIR` entry
count where it was) is optional.

## Done when

- [ ] Every helper above removes what it makes.
- [ ] Running `yarn test` twice leaves `$TMPDIR` with no new `vibes-*`, `repo-doctor-*`, `code-rules-*`, `pkg-doctor-*` entries.
- [ ] `test-doctor` or `test-tiers` states the rule: a test cleans its temp folders.

## Log

- 2026-11-11: filed from the machine disk survey.
