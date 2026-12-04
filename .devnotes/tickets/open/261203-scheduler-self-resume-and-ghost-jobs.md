---
title: "Scheduler: --resume for jobs that checkpoint themselves; flag ghost RUNNING jobs after a host reboot"
status: open
track: scheduler
created: 2026-12-03
updated: 2026-12-03
---

From tecmo-super-bowl (report, 2026-11-27), on `5090-dreams`. Two gaps, missing policy each:

- **Self-checkpointing jobs cannot resume.** `linker-stage-d-all303` (Slurm 1734) hit its 10h limit
  with about 210 of 303 per-source shards written. `run --resume` refused ("does not checkpoint (no
  page_marker)"); `run --rerun` would move `out/` aside and hide the shards. The workaround was an
  ssh `rm` of the job's `DONE`, then a plain `run`. Proposal: a job-spec field (`"self_resumes":
  true`, or `--resume` allowed whenever `checkpoint` is declared) that clears `DONE` and leaves the
  outputs where they are.
- **Ghost jobs after a WSL reboot.** Slurm kept 1731 `RUNNING` for 50+ minutes after the host's WSL
  restarted, with 0% GPU, 83 MiB VRAM and no job process. Proposal: `status`/`follow` flag a
  `RUNNING` job with no matching user process (or 0% GPU) whose host booted after the job started,
  as stale, naming `stop` and resume.

## Done when

- [ ] A self-resuming job resumes without hiding its outputs (test).
- [ ] `status` flags a ghost job (test with a stubbed host).

## Log

- 2026-12-03: filed from the reports sweep (`261127-vibes-scheduler-resume-and-wsl-ghosts`).
