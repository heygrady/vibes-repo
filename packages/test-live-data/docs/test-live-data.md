# The live-data guard

The fast tier runs on every commit and in CI, where the archive drive is absent, slow (USB) or
somewhere else. A test whose result depends on whether that drive is mounted is not a test
(test-doctor skill: a test never needs big data). This guard makes the rule mechanical.

## What it checks

`live_data_roots` (pytest settings, one path a line, relative to the rootdir or absolute) are the
live data. A root that is a symlink guards its target too. While a test runs, `open`
(builtins and `io`), `os.stat`, `os.lstat`, `os.scandir`, `os.listdir` and `sqlite3.connect` on a
path under a root raise an `AssertionError` naming the test, the call and the path. A test that
catches that error still fails, at teardown. The match is on the absolute, normalized path text
(no `realpath`, which would itself touch the drive), cached per absolute path.

The roots' one home is `[tool.pytest.ini_options]` in the repo root's `pyproject.toml`: the
Vitest twin (`packages/test-live-data-vitest`) reads the same two keys, so a repo with both
languages declares them once.

## Opting out

`@pytest.mark.live_data` with `@pytest.mark.slow`: the slow tier is for rare, justified real-data
tests (test-doctor, `references/tiers.md`). `live_data` without `slow` is refused at collection.

## Adopting it

A repo with offenders lists them in `live_data_baseline`, one test id a line (`#` comments). Those
tests run unguarded but recorded; at the end of the run, a baselined test that touched nothing is
listed ("remove from <file>"), so the file only shrinks. New tests are guarded from the first run.

## Tests

`tests/test_guard.py` runs an inner pytest session per case, configured as a consumer repo is:
no roots does nothing; a read under a root fails and names the path; a swallowed error still
fails; `live_data` needs `slow`; a baselined test runs and a fixed one is reported; a root that
is a link guards its target.
