---
title: Scheduler - a fresh submit resets the pull record
status: open
track: scheduler
created: 2026-11-18
updated: 2026-11-18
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
