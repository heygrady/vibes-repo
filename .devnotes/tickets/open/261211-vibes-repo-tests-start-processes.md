---
title: vibes-repo's own fast tests that still start processes (87 baselined)
status: open
track: workflow
created: 2026-12-11
---

## Goal

The process guard (`vibes-test-live-data` 0.3.0, `process_baseline`) landed with vibes-repo's own
offenders baselined in `process-baseline.txt`: 87 Python tests, 61 in `scheduler`, 25 in
`test-impacted`, 1 in `store`. Burn them down: an injected runner (the code takes the function
that runs git, slurm, ssh or the child pytest, and tests pass a fake), or a command, or delete a
test that only proves a real binary works.

## Done when

- [x] `scheduler`: its runners are injected (`remote=` for `Remote.run`, `processes.runner` for
      the tar/cat/rsync streams in pull.py, transfer.py, assets.py, ssh.py, environment.py); the
      fast tests pass `FakeRemote` and `FakeRunner` (tests/conftest.py). The scenarios that prove
      the generated bash moved to the shell selftest command (below); none is in the baseline.
- [x] `test-impacted`: git reads go through one injected reader (`changes.reader`), the
      `impacted-tests` child through `select.analyser`, the child pytest through
      `commands.run.runner`; 21 of 25 on a fake git (tests/conftest.py `FakeGit`, answers from
      workspace snapshots) and a fake analyser. Kept on a real temp repo (`real_ws`), baselined:
      `test_a_change_reaches_the_tests_that_import_it_even_through_a_package_init` and
      `test_importing_one_module_of_a_package_reaches_a_change_its_init_loads` (our
      `package_init` extension runs inside the pytest-impacted child), and
      `test_uncommitted_work_is_measured_against_head_staged_or_not`,
      `test_an_untracked_test_file_is_reached` (in unstaged mode the child reads git itself).
- [x] `store`: its one offender fixed (`manifest.git_reader`).
- [ ] `process-baseline.txt` empty (or each remaining line named here with its reason).

**Superseded 2026-12-21 (owner):** no test calls a real shell, so the shell selftest below is
deleted and its unique cases are `FakeRemote` tests (`tests/test_submit.py`).

### Where each scheduler scenario lives (decision 2026-12-11: (a) + (c), provisional)

Each scenario lives in exactly one place.

**The shell selftest** (`yarn check:scheduler-shell`, run by `yarn check`, about 10-17 s;
`packages/scheduler/selftest/`, guard off, `shell_*.py` so the fast tier never collects it). It
runs the generated bash on a fake host, and `CheckedShell` runs `bash -n` on every remote command
first. These were moved unchanged from `tests/`, and none was dropped:
- shell_driver (6): driver valid bash and bounded, failed setup, run after setup, setup rerun on
  a lock change, requeued job refuses, hard open-file limit.
- shell_run (16): end to end, status/stop/clean, plan warning, unverified replica, failing run
  script, declared outputs without marker, clean trusts host sha, thread caps, missing inputs,
  fresh submit after hand-cleared folder, page folder never pulled, self-resume, resume refused,
  PULLED marker after records expire, OUTPUTS declared, outputs elsewhere.
- shell_pull (8 tests, 9 ids): finished pages once, page depth one, pull_dir replace/keep, empty
  folder, sync_outputs marked/final, top-level digest, final sync recovers (x2), corrupted
  checkpoint.
- shell_retention (4): old finished proven runs, queued run kept, nested markers, outputs elsewhere.
- shell_environment (4): setup as its own job, built env not rebuilt, no agent key, container
  refused.
- shell_follow (3): cgroup health read, ghost scan, status flags ghosts.
- shell_assets (1): verify script; shell_transfer (1): small by tar, big by parts, rerun skipped;
  shell_workspace (1): workspace spec runs through.
- shell_syntax (new, 6 ids): `bash -n` over driver (plain, container, build), build script,
  verify script, ghost scan.

**Unit tests** (`tests/`, no process): the 16 converted earlier, plus 8 new ones on the runner seam
that assert the argv and the parse:
- pull_dir tar stream, verified and corrupted (x2);
- top-level files by cat, digest mismatch kept on the host;
- small-file upload as local tar into a remote tar, and a failed remote tar stops it;
- a part sent by cat and checked by digest;
- asset push: rsync argv, manifest and verify script sent, cleanup;
- a failed remote command stops the push.

## Log

- 2026-12-11 (CI-speed session): filed when the guard landed (PR #239).
- 2026-12-11 (process burndown agent): 87 -> 49. scheduler 16 (fake host; pinned-key fingerprint
  computed in Python; job.env quoting read with `shlex`), test-impacted 21 (three runner seams),
  store 1. Timings: scheduler 10.2 s -> 8.5-10 s (103 -> 104 tests), test-impacted 1.5 s (the
  4 real-repo tests are 0.25-0.29 s each), store 0.1 s. 45 scheduler tests wait on the decision
  above.
- 2026-12-11 (process burndown agent, round 2): owner call (a)+(c), provisional. 45 shell scenarios
  -> `yarn check:scheduler-shell` (+ a `bash -n` pass); `processes.runner` seam + 8 stream unit
  tests. Baseline: scheduler 0 lines; 4 test-impacted lines left (named above). Fast scheduler
  tests 10.2 s -> 0.1 s (67 tests).

- 2026-12-11: down to 4 (PR #240): scheduler and store moved onto runner seams and
  `check:scheduler-shell`; what is left is 4 test-impacted tests whose subject is git's view of a
  real repo (package init reach, untracked tests, staged vs HEAD). Next: a git-reader seam for
  those, or move them to a `check:` command; then close.
