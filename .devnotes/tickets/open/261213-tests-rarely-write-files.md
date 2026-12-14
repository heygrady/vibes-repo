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

## Done when

- test-doctor states the policy: code under test takes data, streams or paths it is handed; a
  test passes in-memory data (`io.BytesIO`/`StringIO`, in-memory SQLite, a dict of rows) and
  writes a real file only to test file I/O itself; for those few, an in-memory file system
  (pyfakefs scoped to that test or module, `memfs` in TS) rather than `tmp_path`.
- The 2026-12-10 measurement (pyfakefs per test 2-3x slower, module and `/proc` leaks with a
  shared fake) is re-read against that narrower use: a handful of tests, not every test.
- A per-repo burndown: count tests touching `tmp_path`/`tempfile` (tecmo has ~300 test files
  that write files), convert by package with test-doctor, highest-churn first.
- Whether test-ram-temp still earns a package once few tests write files (Linux CI only), or is
  retired.

## Log

- 2026-12-13: filed from the tecmo appearance session; plugin change on its branch.
