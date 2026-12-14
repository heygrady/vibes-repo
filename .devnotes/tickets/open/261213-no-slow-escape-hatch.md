---
title: No slow escape hatch - time budgets instead of a slow tier
status: open
track: standards
---

## What

Owner, 2026-12-13, answering the disk guard's "Exempt: tests marked `slow` or `disk_io`" with the
note football-scans `.operator/slow-tests.md`: a `slow` marker becomes a dumping ground for poorly
isolated tests ("Marker Escapism"), agents reach for it as the path of least resistance, and a
test that is not run continuously is dead code (Google test sizes, Fowler, Meszaros' Slow Tests
smell, Beck). The note's rules: no `slow`/`skip`/`xfail` to bypass performance or I/O rules;
every test runs on every PR; a hard per-test timeout (~1 s, `pytest-timeout`, Vitest
`testTimeout`); no real wall-clock waits (inject a clock: `time-machine`, `vi.useFakeTimers()`);
a capped integration budget; consolidate edge cases into fast unit tests.

Done on `fix/disk-guard-no-slow-escape`: the disk guard no longer exempts `slow`, and
`disk_io_max` caps the `disk_io` marker.

## Done when

- test-doctor's tiers (`SKILL.md`, `references/tiers.md`) drop the slow tier as an exemption:
  what is slow is refactored or deleted; the few true boundary checks (a real model contract, a
  real binary) become commands or a capped, budgeted integration set, run continuously.
- The process and live-data guards stop exempting `slow`, each with a recorded baseline so
  nothing turns red at a pin bump.
- A per-test timeout in the shared pytest and Vitest settings (repos opt in with a baseline of
  current offenders), and a no-real-sleep rule with an injected clock.
- Each consumer repo's `test:slow` and `slow`-marked tests are counted, then burned down by
  package (refactor or delete); the repo's `AGENTS.md` and CI stop presenting a slow gate.

## Log

- 2026-12-13: filed from the tecmo appearance session while landing the disk guard.
