# test-ram-temp: the spec

Status: being retired. Consumers drop the plugin at their next pin bump; the package is deleted once
no repo pins it (ticket `261213-tests-rarely-write-files`). The how-to that replaces it is
`skills/test-doctor/references/infrastructure.md`.

Owner, 2026-12-13, superseding the macOS half: "You don't need to write real files in tests
hardly ever. (A memfs was the 2026-12-13 first word; superseded the same day by zero infrastructure: delete the test.) Mounting a RAM Disk after boot and keeping forever
is the absolutely worst way to handle this." The plugin no longer mounts one; the in-memory test
policy is the ticket `261213-tests-rarely-write-files`.

Owner, 2026-12-10 (history, SUPERSEDED by the word above): tests do not touch the real disk; in Python the scalable way is `tmp_path` on a
RAM disk, not a fake file system (measured: pyfakefs per test 2-3x slower; a shared fake at parity
but with module and `/proc` leaks; real `tmp_path` fast and exact).

What the tests check (`tests/test_plugin.py`):

- the RAM root per platform: `/dev/shm` on Linux when writable; nothing on macOS (never mounts
  a RAM disk) or elsewhere;
- a run's `tmp_path`, `TMPDIR` and `tempfile.gettempdir()` sit under the root, and its folder is
  gone after the run;
- `VIBES_TEST_RAM=0` and an explicit `--basetemp` leave pytest's default alone;
- only run folders whose process is gone are pruned.

Not tested: that RAM is RAM (the OS's job).
