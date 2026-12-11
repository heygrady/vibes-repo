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

- [ ] `scheduler`: its runners (ssh, slurm, rsync) are injected; tests pass fakes.
- [ ] `test-impacted`: git reads go through one injected reader; repo fixtures fake it, except a
      few that must read a real temp repo (kept and named here with the reason, or moved to the
      pytester exemption if they test the plugin end to end).
- [ ] `store`: its one offender fixed.
- [ ] `process-baseline.txt` empty (or each remaining line named here with its reason).

## Log

- 2026-12-11 (CI-speed session): filed when the guard landed (PR #239).
