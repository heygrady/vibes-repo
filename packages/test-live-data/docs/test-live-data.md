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

`@pytest.mark.live_data` with `@pytest.mark.slow`: a legacy opt-out, being retired with the slow
tier (a test that needs real data is a validation command or is deleted; test-doctor,
`references/tiers.md`). `live_data` without `slow` is refused at collection.

## Adopting it

A repo with offenders lists them in `live_data_baseline`, one test id a line (`#` comments). Those
tests run unguarded but recorded; at the end of the run, a baselined test that touched nothing is
listed ("remove from <file>"), so the file only shrinks. New tests are guarded from the first run.

## The process guard

Today's CI failures were child processes (a binary missing on the runner, a resource guardian,
Node), and the live-data checks cannot see inside a child. Owner policy (2026-12-11): fast tests
are isolated and fast; a test that needs a real process is a smell: give the code a seam (inject
the runner or spawner) and pass a fake, or make the check a command, never a slow test.

`processes.py` patches, once per session (at `pytest_configure`), `subprocess.Popen._execute_child`
(so `run`, `call`, `check_output`, `os.popen` and asyncio's transports, however imported),
`os.system`, `os.posix_spawn`/`posix_spawnp`, `os.fork`/`forkpty`, the `os.exec*` family,
`asyncio.create_subprocess_exec`/`_shell` (for a clearer name) and
`multiprocessing.util.spawnv_passfds`. From a test's setup to its teardown each raises an
`AssertionError` naming the test and the call; a swallowed one fails the teardown. Between tests
the patches pass straight through. An inline inner session (`pytester.runpytest`) pushes its own
guard and pops it at unconfigure.

- **On by default.** Installing the plugin turns it on. `process_guard = false` in the pytest
  settings, or `VIBES_TEST_PROCESS_GUARD=0` (also `false`, `no`, `off`), turns only this part off.
- **Exempt:** tests marked `slow` (the slow tier is the skip tier, being burned down) and tests
  that use the `pytester` (or `testdir`) fixture, whose point is an inner pytest.
- **Baseline:** `process_baseline`, the same format as the live-data one; a baselined test that
  started nothing is listed at the end ("remove from <file>").
- **Not seen:** a name bound before the patch (`from os import system` at import time) and
  native code that forks on its own.

## The disk guard

Owner, 2026-12-13: "Consider that tests that write real files to a disk are silly tests that likely
should not exist at all." The `disk` module patches, once per session, `builtins.open`/`io.open`
in a write, append, create or update mode, `os.open` with a write flag, and `os.mkdir`,
`makedirs`, `rename`, `replace`, `remove`, `unlink`, `rmdir`, `symlink`, `link` and
`shutil.rmtree`; asking for `tmp_path`, `tmp_path_factory`, `tmpdir` or `tmpdir_factory` counts
as using the disk. From setup to teardown each raises an `AssertionError` naming the test and the
call; a swallowed one fails the teardown (an error). Reads are not guarded.

- **Off by default** (`disk_guard = false`): every repo starts with offenders, so turning it on at
  a pin bump would turn suites red. `VIBES_TEST_DISK_GUARD=record` runs it in record mode: nothing
  fails and every test that used the disk is written to `disk_baseline` (baseline entries this
  run did not collect are kept; ones it ran that no longer touch the disk drop out). Then
  `disk_guard = true`.
- **Exempt:** only `pytester` runs, whose point is an inner pytest. No marker exempts a test
  (owner, 2026-12-13: "Do not write tests that touch a filesystem, a database, a network, or a
  subprocess ... Delete it instead"): not `slow`, not any other marker. A test that needs the disk is deleted after its logic is extracted.
- **Baseline:** the same format as the others; a baselined test that wrote nothing is listed at
  the end ("remove from <file>").
- **Not seen:** a C library opening a path itself (sqlite on a file, pyarrow, Pillow) and a child
  process; pyfakefs swaps the patched calls for its own while `fs` is active, so such a test
  passes the guard but is still off policy (no pyfakefs, no memfs).

## Tests

`tests/test_disk.py` runs inner sessions for the disk guard: off by default; on, a `tmp_path`
test errors, a `tempfile` write fails, a swallowed write errors at teardown, reads pass, a
`slow` one does not; record writes the baseline, and a baselined clean test is reported.

`tests/test_guard.py` runs an inner pytest session per case, configured as a consumer repo is:
no roots does nothing; a read under a root fails and names the path; a swallowed error still
fails; `live_data` needs `slow`; a baselined test runs and a fixed one is reported; a root that
is a link guards its target. `tests/test_processes.py` does the same for the process guard: each
patched call fails naming it, a fixture's spawn errors the test, `slow` passes, a swallowed error
fails, the ini and env switches turn off only that part, the baseline and its stale report, and a
`pytester` test may run an inner pytest.
