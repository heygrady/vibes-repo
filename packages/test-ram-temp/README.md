# vibes-test-ram-temp

> **Being retired (owner, 2026-12-13).** A RAM folder is not the answer: "Tests shouldn't touch the
> real disk ... a ram disk is not the right solution ... tests that write real files to a disk
> are silly tests that likely should not exist at all." Consumers drop this plugin at their next
> pin bump and delete their file-writing tests instead
> ([test-doctor, infrastructure.md](../../skills/test-doctor/references/infrastructure.md); ticket
> `261213-tests-rarely-write-files`). The package is deleted once no repo pins it. No new
> consumers.

A pytest plugin: every run's temp folders live on a RAM disk. `tmp_path` (pytest's base temp) and
`TMPDIR` (so `tempfile` and child processes) point at a RAM-backed folder: zero SSD writes, native
speed, real OS semantics (SQLite, pyarrow, DuckDB, subprocesses, locks all work), and no
monkeypatching. (History: it was meant to replace pyfakefs, 2026-12-10; superseded.)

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
