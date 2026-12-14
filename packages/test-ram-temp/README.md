# vibes-test-ram-temp

A pytest plugin: every run's temp folders live on a RAM disk. `tmp_path` (pytest's base temp) and
`TMPDIR` (so `tempfile` and child processes) point at a RAM-backed folder: zero SSD writes, native
speed, real OS semantics (SQLite, pyarrow, DuckDB, subprocesses, locks all work), and no
monkeypatching. It replaces in-memory fake file systems for Python tests (pyfakefs patched every
module, was slower, hid `/proc` and leaked module state).

```toml
# pyproject.toml (root dev group)
vibes-test-ram-temp = { git = "https://github.com/heygrady/vibes-repo.git", tag = "test-ram-temp@<version>", subdirectory = "packages/test-ram-temp" }
```

Installed, it is on: nothing to configure.

- **Linux / CI:** `/dev/shm`.
- **macOS:** nothing: pytest's default temp. The plugin never mounts a RAM disk (owner,
  2026-12-13); `vibes-test-ram-temp eject` removes `/Volumes/VibesTestRAM` left by 0.1.0.
- Each run uses `pytest-<repo>-<pid>/` there and removes it at the end; folders of killed runs are
  pruned at the next start. xdist workers inherit it.
- `VIBES_TEST_RAM=0` or an explicit `--basetemp` turns it off; `VIBES_TEST_RAM_ROOT=<folder>`
  names another RAM folder. No RAM root: nothing changes. The header line says where temp went.

Spec: [docs/test-ram-temp.md](docs/test-ram-temp.md).
