---
title: Scheduler - a fresh submit resets the pull record
status: closed
track: scheduler
created: 2026-11-18
updated: 2026-12-04
---

football-scans, 2026-11-18. A full cross-fitted annotate (`block-type-annotate-s5-crossfit-v33`, Slurm 861)
finished cleanly, but the scheduler pulled only its logs. The job's `out/layer/` (with its
`manifest.json` page marker) stayed on the host.

**Cause.** The local state file (`.local/rented-gpu/host-5090-<job name>.json`) is keyed by job name.
A tagged smoke run of the same job, with `${TAG:-}` in `download_to` but not in `name`, had already
recorded `pulled_pages: ["layer"]` and `synced: ["layer"]`. Before the full run, the agent cleared
the host run folder by hand rather than using `--rerun`. The fresh submit kept the old record, so
`pull_pages` and the final `sync_outputs` both skipped `layer`, and the job reported success.

**Repo-side guard (done in football-scans, 5cbf641f).** The annotate job specs now put `${TAG:-}` in
`name` too.

**Fix wanted here.** Either:
- a fresh submit, with the host run folder absent or no `DONE`, resets `pulled_pages`/`synced`; or
- the state is keyed by `download_to`.

Also worth adding: when a job ends with a page-marker folder on the host that was never pulled
into `download_to`, say so out loud. Don't report success.

Done when a smoke-then-full sequence with a hand-cleared host folder pulls the full run's pages,
with a test.

## Log

- 2026-11-21 (football-scans, region session): a related failure.
  - **What happened:** the scheduler's follower read a still-running job (football-scans
    continuation-next, Slurm 1019) as gone at 20:45 and booked a false `exit 1`.
  - **Pull record:** it would not re-pull partly pulled folders afterwards.
  - **Workaround (off policy):** the worker rsynced `ranker/` and `measure/` from the host by hand.
  - **Fix wanted:** the follower confirms a job is gone with `sacct` before declaring it; a re-pull
    resumes a partly pulled page folder.
- 2026-11-21 (football-scans lead): false "gone" fixed on fix/scheduler-follow-confirms-gone.
  `slurm_state` returns None on a failed read (follow retries; run/stop/clean refuse). A job
  squeue stops listing is checked with `slurm_ended` (sacct): active keeps it followed, no answer
  waits `GONE_POLLS` (3) polls. Tests in `tests/test_follow.py`. The re-pull half was already in
  0.1.3; football-scans bumps its pin from 0.1.2 once this releases. Done when that bump lands.
- 2026-12-04 (fix/scheduler-pull-reset): fixed.
  - **Chosen:** a fresh submit (not `--resume`) clears `pulled_pages` and `synced` (`commands.forget_pulls`),
    before preflight. Not keying by `download_to`: the state file also serves `clean`, `status` and `stop`,
    which only know the job name, and a second key would leave stale records behind.
  - **Not pulled:** `pull.unpulled_pages` lists host page folders with no marker under `download_to`;
    `run` and `pull` say how many and name them, and return 1.
  - **Tests:** `tests/test_run.py` (smoke then full with the host folder cleared by hand; a page folder never pulled is not success).
  - **Consumers to bump:** football-scans (`tools/rented-gpu`, pin scheduler@0.1.4) and tecmo-super-bowl (`tools/rented-gpu/launcher`, pin scheduler@0.4.1) bump once this releases. Done-when met in the package; ticket stays open for the bumps.
- 2026-12-04: closed: the done-when holds (smoke-then-full test in tests/test_run.py). Consumers take it in their next bump: football-scans pins scheduler@0.1.4 (far behind), tecmo 0.4.1 (catch-up postponed by the owner).
