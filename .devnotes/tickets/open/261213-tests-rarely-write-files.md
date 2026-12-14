---
title: Tests rarely write real files; in-memory when they must
status: open
track: standards
---

## What

Owner, 2026-12-13, on the 1 GiB `VibesTestRAM` disk test-ram-temp 0.1.0 mounted on the first run
and kept until reboot: "That's silly and overkill. 1. You don't need to write real files in tests
hardly ever 2. If you do, using a memfs is ideal 3. Mounting a RAM Disk after boot and keeping
forever is the absolutely worst way to handle this."

Done in this ticket's first pass (`fix/test-ram-temp-no-mac-disk`): the plugin never mounts a
macOS RAM disk; Linux keeps `/dev/shm` (already there, no mount).

Owner, 2026-12-13, second word: "Tests shouldn't touch the real disk. And yet, an permanently
mounted ram disk is still a terrible idea. And also, a ram disk is not the right solution.
Consider that tests that write real files to a disk are silly tests that likely should not exist
at all." Background the owner left: football-scans `.operator/file-tests.md` (Feathers, Bernhardt's
functional core and imperative shell, Khorikov, Cosmic Python ch. 3; a 4-tier ladder: pure logic
~85%, storage port ~10%, fake fs ~4% as quarantine, real `tmp_path` <1-2%; five refactor
patterns; a ratchet).

## Done when

- test-doctor and test-temp-folders state the ladder (done on `fix/test-ram-temp-no-mac-disk`).
- **A disk guard** in `vibes-test-live-data` (beside the process guard, same shape): a fast test
  that opens a file for writing outside pytest's own machinery fails, unless it is listed in a
  `disk_baseline` burning down or marked; `slow` exempt; a stale baseline entry is reported.
  Its Vitest twin for `node:fs` writes.
- **test-ram-temp retired:** consumers drop it at their next pin bump; the package is deleted
  once no repo pins it (Linux `/dev/shm` was harmless, but a RAM folder is not the answer).
- **Burndown per repo**, by package with test-doctor, highest churn first: count with the guard's
  baseline (tecmo has ~300 test files writing files); each fix applies a pattern (split the
  read-transform-write sandwich, pass paths not trees, `:memory:`/`BytesIO`, build the config
  object, parse fixture stdout) and deletes tests that only tested the standard library.

## Log

- 2026-12-13: filed from the tecmo appearance session; plugin change on its branch.
- 2026-12-13: wrote `skills/test-doctor/references/file-system.md` (five patterns, procedure, tmp_path and fake-fs rules), linked it from test-doctor, fixed test-temp-folders, skills README, AGENTS.md row and test-ram-temp README/spec to say the package is retiring. Disk guard still to build.
- 2026-12-13: owner refined the ladder (ports, not engines): `:memory:` SQLite/DuckDB and `BytesIO` Parquet are not a general answer, only one adapter contract test per adapter class; rung 2 is a port with a fake; stub at the domain boundary, never the driver. test-doctor SKILL.md and `references/file-system.md` (pattern 3 is now the repository boundary) updated.
