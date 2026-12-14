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

- test-doctor and test-temp-folders state the zero-infrastructure rule (the ladder, first done on `fix/test-ram-temp-no-mac-disk`, is superseded 2026-12-13).
- **A disk guard** in `vibes-test-live-data` (beside the process guard, same shape): a fast test
  that opens a file for writing outside pytest's own machinery fails, unless it is listed in a
  `disk_baseline` burning down; no marker exempts it (`disk_io` is gone); a stale baseline entry is reported.
  Its Vitest twin for `node:fs` writes.
- **test-ram-temp retired:** consumers drop it at their next pin bump; the package is deleted
  once no repo pins it (Linux `/dev/shm` was harmless, but a RAM folder is not the answer).
- **Burndown per repo**, by package with test-doctor, highest churn first: count with the guard's
  baseline (tecmo has ~300 test files writing files). The goal is **deletion after extraction**,
  not conversion to fakes of engines: each fix extracts the decision logic into a function over
  plain data (tested in memory), leaves a 1-3 line shell with no test, and deletes the remaining
  file, database, network and subprocess tests, tests that only assert a file was written, and
  duplicates. No `:memory:`, `BytesIO` engine, pyfakefs, memfs, `tmp_path` or `slow` on the way.

## Log

- 2026-12-13: filed from the tecmo appearance session; plugin change on its branch.
- 2026-12-13: wrote `skills/test-doctor/references/file-system.md` (five patterns, procedure, tmp_path and fake-fs rules), linked it from test-doctor, fixed test-temp-folders, skills README, AGENTS.md row and test-ram-temp README/spec to say the package is retiring. Disk guard still to build.
- 2026-12-13: owner refined the ladder (ports, not engines): `:memory:` SQLite/DuckDB and `BytesIO` Parquet are not a general answer, only one adapter contract test per adapter class; rung 2 is a port with a fake; stub at the domain boundary, never the driver. test-doctor SKILL.md and `references/file-system.md` (pattern 3 is now the repository boundary) updated.
- 2026-12-13: owner's final policy on `fix/zero-infrastructure-tests`: "Do not write tests that touch a filesystem, a database, a network, or a subprocess. If you think your test needs real infrastructure (or even a simulated infrastructure engine like pyfakefs, memfs, or sqlite3(":memory:")), you are almost certainly wrong. Any test heavy enough to require real infrastructure is too slow to run continuously, which means nobody will run it, which means there is no point in writing it. Delete it instead." The ladder (adapter contract test, fake fs as quarantine, `tmp_path` last, `disk_io`) is gone: zero escape hatches, three moves (pass values; fake at your own boundary; delete). `references/file-system.md` is now `references/infrastructure.md`; test-doctor, tiers, test-temp-folders, the catalog and test-live-data docs agree; `disk_io` and `disk_io_max` removed from the disk guard (e14eeec9). Retiring the slow tier's mechanics is `261213-no-slow-escape-hatch`.
- 2026-12-13: owner refinement (`owner-contract-note`): a test of how we use a resource exists only to codify OUR contract with it; we mock the FS/runner because we know the standard library, assert it was called with the expected arguments (and order where order is policy), and the real operation never completes. Not interesting policy means no test. test-doctor SKILL.md and `references/infrastructure.md` now have four moves (new move 3, assert our contract; the blanket "never mock open/pathlib/subprocess" is replaced by "never let it run"), with a Python write-then-replace and a TS git-argv example; tiers, test-temp-folders and test-live-data README agree.
- 2026-12-13: owner rule (`owner-mock-owned-note`): only mock types you own (GOOS ch. 8; Fowler, Mocks Aren't Stubs). Move 3 is now a thin domain adapter plus `Mock(spec=Port)` asserting `mock_calls`; patching `builtins.open`, `os`, `shutil`, `pathlib.Path`, `subprocess` or Node `fs`/`child_process` is never acceptable, seam or not (the "acceptable when there is no seam yet" line is gone). test-doctor SKILL.md and `references/infrastructure.md` (ArtifactStorage example, TS `Git` port), tiers, test-temp-folders and test-live-data README agree.
