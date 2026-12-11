---
title: "A live-data guard for Vitest: TS fast tests never read the archive, live stores or the HF cache"
status: closed
track: standards
labels: [tests, vitest, live-data]
created: 2026-12-10
updated: 2026-12-10
links:
  - packages/test-live-data-vitest/docs/test-live-data-vitest.md
  - packages/test-live-data/README.md
---

`vibes-test-live-data` guards Python's fast tier (open/stat/scandir/sqlite under declared roots,
`~` and `$VAR` roots for the HF cache). TypeScript has no equivalent: tecmo relies on per-file
literal guards, so a Vitest test can still read `.archive`, `.local/store` or an HF model.

## Plan

A Vitest setup file (published from vibes-repo, wired by the template's `vite.config.ts`) that
wraps `node:fs` / `node:fs/promises` reads and stats under the same declared roots (read from one
config shared with the Python plugin), failing the test with the path; `slow` + `live_data`
opt-out as in Python; a baseline file for burning down.

## Done when

- [x] Built: `packages/test-live-data-vitest` (`@heygrady/test-live-data-vitest/setup`), reading
      `[tool.pytest.ini_options]` in the root `pyproject.toml` (Vitest `provide` only without one);
      documented in test-doctor.
- [x] Published (next release ceremony; GitHub Packages).
- [x] In the template (`vibes-repo-example`): after the publish, add the devDependency,
      `setupFiles: ["@heygrady/test-live-data-vitest/setup"]` and the `live_data` tag in
      `vite.config.ts` (both tiers), and declare `live_data_roots` in its `pyproject.toml`
      (it declares none yet, so the Python plugin is inert there too). Not wired now: the package
      is unpublished, and a link to it would break the template's fresh clone.
- [x] tecmo and football-scans on it with a baseline (or none).

## Log

- 2026-12-10: filed from tecmo's domain review (CI-speed session).
- 2026-12-10: built on feat/test-live-data-ts. Wraps node:fs (sync, callback, promises) and
  node:sqlite's DatabaseSync, with syncBuiltinESMExports so named imports are caught; the slow
  tier is a `*.slow_test.ts`/`*.slow.test.ts` file, a `slow` project or tag; the opt-out is the
  Vitest tag `live_data`. Blind spots (docs): worker threads, child processes, native addons
  (better-sqlite3, DuckDB), module imports, top-level and beforeAll/afterAll code.
- 2026-12-11: closed. 0.1.0 is published; the template, tecmo and football-scans run it (tecmo's
  baseline: 5 TS tests the v8.2 retirement deletes). vibes-model and stock-vibes follow in their
  test-standards rollout.
