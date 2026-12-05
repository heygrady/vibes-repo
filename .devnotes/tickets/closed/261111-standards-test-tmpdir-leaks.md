---
title: "vibes-repo tool tests leak mkdtemp folders into $TMPDIR (19 GB, 319k entries)"
status: closed
track: standards
created: 2026-11-11
updated: 2026-12-04
---

Producer fix for [261111-standards-machine-disk-burndown](../open/261111-standards-machine-disk-burndown.md)
(report: [261111-machine-disk-survey](../../notes/261111-machine-disk-survey.md)). `$TMPDIR` held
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

- [x] Every helper above removes what it makes.
- [x] Running `yarn test` twice leaves `$TMPDIR` with no new `vibes-*`, `repo-doctor-*`, `code-rules-*`, `pkg-doctor-*` entries.
- [x] `test-doctor` or `test-tiers` states the rule: a test cleans its temp folders.

## Log

- 2026-11-11: filed from the machine disk survey.
- 2026-11-11: fixed. One `tests/temp.ts` per package (`tempDir(prefix)`: registers each folder,
  removes them in `afterAll`, plus an `exit` hook); a package may not import outside itself, so
  the helper is a copy in code-rules, flow, git-hooks, pkg-doctor, publish, repo-doctor and
  vibes-config. All 27 test and fixture files with `mkdtempSync(join(tmpdir(), ...))` use it (the
  partly cleaned ones too, so every path is covered). `create-pr.ts` removes its folder in a
  `finally`. `plan.ts` and `new-repo/create.ts` already cleaned in a `finally`. New skill
  `test-temp-folders` (core), pointed to from `test-doctor` and the catalog.
- Producers by prefix: `vibes-flow*` (flow fixtures, `create-pr.ts` at runtime), `vibes-publish*`
  and `vibes-hooks*` (publish and git-hooks fixtures), `vibes-config-*`, `pkg-doctor-*`,
  `repo-doctor-*`, `new-repo-*`, `storage-*`, `secrets-bin-*`, `drift-*`, `pin-latest-*`,
  `gh-protect-*`, `flow-*`, `code-rules-*`. All in this repo's fast tier, which the commit hooks run
  on every commit in vibes-repo, hence the rate. None of the test helpers is exported, so
  football-scans, tecmo-super-bowl and text-geometry do not make these.
- Measured with a marker file around `yarn test` (115 files, 684 tests, plus pytest): before the
  fix `$TMPDIR` held 313,252 entries and one run added on the order of 1,000+ (about 100k a day);
  after, new entries from our prefixes: 0 (three runs). Entries still appearing from others, not
  ours: `rig-reviewer-*` (vibes-model rig-core, below), `tmp-*` (about 60 in minutes, empty folders,
  from tecmo-super-bowl's Deno tests: `makeTempDir`-style, not checked here), `pytest-of-*`,
  `plan-*.json`.
- Other repos (not fixed here): `rig-reviewer-*` is rig-core's `isolated()`; filed
  `vibes-model/.devnotes/tickets/open/261111-rig-core-reviewer-tmp-leak.md`. tecmo `tmp-*`: needs
  a ticket there (owner's repo, in-flight work); football-scans Python `tempfile` not grepped.
- Optional guard (a code-rules finding for bare `mkdtemp` in tests): not added; a convention the
  skill states and the verify recipe measures, per "no oversensitive alarms". File it if leaks recur.
- 2026-11-11: vibes-model rig-core `rig-reviewer-*` leak fixed and merged (heygrady/vibes-model#21): `packet_folder` removes the folder when a call raises, the runner releases in a `finally`, an atexit/SIGTERM sweep backs it up; its tests add 0 folders to `$TMPDIR` (marker recipe). Old-code runs still in flight keep adding a few until they restart.
- 2026-12-04: closed (completed). Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)): `$TMPDIR` is 287 MB and 1,002 entries (was 19.4 GB, 318,898). One regression found by the same read: `packages/flow/tests/features/finish/finish.test.ts` used raw `mkdtempSync` for `vibes-flow-finish-wt-*` (91 folders left in a day); now uses the package's `tempDir` (no other raw `mkdtemp` or `tmpdir()` left in `packages/*/tests`), the folders removed, flow tests green.
