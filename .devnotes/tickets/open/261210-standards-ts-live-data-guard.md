---
title: "A live-data guard for Vitest: TS fast tests never read the archive, live stores or the HF cache"
status: open
track: standards
labels: [tests, vitest, live-data]
created: 2026-12-10
updated: 2026-12-10
links:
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

- [ ] Published, in the template, documented in test-doctor; tecmo and football-scans on it with
      a baseline (or none).

## Log

- 2026-12-10: filed from tecmo's domain review (CI-speed session).
