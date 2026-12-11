# test-ram-temp: the spec

Owner, 2026-12-10: tests do not touch the real disk; in Python the scalable way is `tmp_path` on a
RAM disk, not a fake file system (measured: pyfakefs per test 2-3x slower; a shared fake at parity
but with module and `/proc` leaks; real `tmp_path` fast and exact).

What the tests check (`tests/test_plugin.py`):

- the RAM root per platform: `/dev/shm` on Linux when writable; on macOS the volume, created when
  missing; nothing elsewhere or when creation fails;
- a run's `tmp_path`, `TMPDIR` and `tempfile.gettempdir()` sit under the root, and its folder is
  gone after the run;
- `VIBES_TEST_RAM=0` and an explicit `--basetemp` leave pytest's default alone;
- only run folders whose process is gone are pruned.

Not tested: that RAM is RAM (the OS's job), and the real `hdiutil`/`diskutil` calls (behind
`create_mac`).
