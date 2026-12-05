---
title: "Scheduler: --resume for jobs that checkpoint themselves; flag ghost RUNNING jobs after a host reboot"
status: closed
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

- [x] A self-resuming job resumes without hiding its outputs (test).
- [x] `status` flags a ghost job (test with a stubbed host).

## Log

- 2026-12-03: filed from the reports sweep (`261127-vibes-scheduler-resume-and-wsl-ghosts`).
- 2026-12-04: built. `"self_resumes": true|"<why>"` in the job spec: counts as saving as it goes and lets `--resume` clear `DONE` and keep `outputs_dir` and the pull record (`spec.self_resumes`). Ghosts: `health.ghost_scan` flags a squeue RUNNING job that started before the host's boot (`/proc/stat` btime); `status` prints `GHOST:` and `follow` says it once, naming `stop` then `run --resume`; read-only, never cancels. Tests in test_spec, test_run, test_follow; docs/spec.md, scheduler.md, README. Not done: GPU-0% signal (boot time is the reliable, host-local one).
