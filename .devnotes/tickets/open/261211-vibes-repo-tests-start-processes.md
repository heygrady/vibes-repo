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

- [ ] `scheduler`: its runners (ssh, slurm, rsync) are injected; tests pass fakes. 16 of 61
      done on a `FakeRemote` (tests/conftest.py: scripted replies, records every command) through
      the existing `remote=` seam; 45 left (below).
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

### What is left in `scheduler` (45), and the decision it needs

The rest run the launcher's generated shell for real: `driver.sh` (test_driver 6), the remote
scripts behind upload, pull and verify (test_run 16, test_pull 9, test_transfer 1, test_workspace
1, test_assets 1), the shell-side decisions in retention's run listing and the OUTPUTS reader
(test_retention 4), the ghost scan's boot comparison and the cgroup read (test_follow 3), and the
private-git build (test_environment 4). What they prove is the bash, so a canned-output fake
keeps only the argv and the parse and drops that proof. Owner call: (a) convert anyway (argv +
parse), (b) keep a few shell-contract tests named here, or (c) move the fake-host end-to-end set
to a command (`vibes-scheduler` selftest or an e2e pathway). The seam for (a) is in place for the
`Remote.run` calls; `pull.py`, `transfer.py` and `assets.py` still call `subprocess` on
`remote.argv(...)` directly (tar and rsync streams) and need a runner seam first.

## Log

- 2026-12-11 (CI-speed session): filed when the guard landed (PR #239).
- 2026-12-11 (process burndown agent): 87 -> 49. scheduler 16 (fake host; pinned-key fingerprint
  computed in Python; job.env quoting read with `shlex`), test-impacted 21 (three runner seams),
  store 1. Timings: scheduler 10.2 s -> 8.5-10 s (103 -> 104 tests), test-impacted 1.5 s (the
  4 real-repo tests are 0.25-0.29 s each), store 0.1 s. 45 scheduler tests wait on the decision
  above.
