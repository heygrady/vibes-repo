---
title: "vibes-scheduler watches every run: sampling, job-doctor, trust ladder, plan check"
status: open
track: standards
created: 2026-12-11
updated: 2026-12-11
---

Wave 4 of [261210-workflow-job-health-burndown](261210-workflow-job-health-burndown.md). Policy:
`skills/work-loop/references/job-health.md` (the four-stage ladder, the six signatures).

## Why

Every tecmo and football-scans job is judged only when someone writes sampling into its run
script; most do not, and nothing records whether a job spec has earned a full run. Waves 2-3 did
the wrapping by hand for two tecmo scripts. The scheduler is the one place every job passes.

## Plan

- **W1 Sample by default.** `driver.driver()` runs `run.sh` under `host-core sample --out
  out/telemetry` (the job's `outputs_dir`), using the host-core that the host config names
  (`host.json` or the repo's scheduler config: a path to a `host-core` executable on the host,
  installed once from a pinned tag; the job's own venv may not have it). Spec field
  `"telemetry"`: absent = sample; `false` needs `"telemetry_reason"`; `"self"` = the run script
  samples itself (no nesting). `HOST_CORE_PROGRESS` is set so producers' `Progress` lands in the
  same folder. Containers: the sampler runs outside the container on the host.
- **W2 Judge.** `pull` runs `host-core job-doctor` over the pulled telemetry and keeps
  `job-doctor.txt` beside it (a sustained signature prints red with its recovery row); `status`
  runs it remotely on running jobs' telemetry.
- **W3 Trust ladder.** `job-trust.json` beside the spec's runs record: per spec digest (or its
  declared `code_version`), the smoke, burn-in and full runs with their verdicts. `run --mode
  smoke|burnin|full` (spec fields give each mode's env/limits); a full run of an untrusted spec
  refuses without smoke and burn-in records, or `--skip-ladder "<reason>"` written into the run.
- **W4 Plan step.** Spec field `"plan"`: a command run before `run.sh` (same env); its stdout is
  kept as `out/plan/plan.txt`; when it prints the scheduler's sentinel (`nothing to run`), the job
  ends ok without running.
- **W5 `gpu_pool` in host-core** (vibes-model): `host_core.gpu_pool(workers, per_worker_mib, ...)
  -> (workers, memory_fraction)` from tecmo's `tecmo_stage_receipts.gpu_pool`.
- **W6** Release, bump tecmo and football-scans.

## Done when

- [ ] W1-W4 in the scheduler with tests (fixture specs, a fake remote; no host).
- [ ] W5 released in host-core; tecmo re-exports, then drops its copy.
- [ ] One football-scans job and one tecmo job: smoke, burn-in, full through the scheduler,
  telemetry kept, `job-doctor` green at finish, trust record written.

## Log

- 2026-12-11: filed at the start of wave 4 (lead).
- 2026-12-11 (lead): **W1, W2, W4 landed** (`b8b5563c`; 88 fast tests, 60 shell selftests).
  Design as built: `host_core` in the hosts.json host entry (path or name on its `path`); none
  configured or not found = one `[driver] telemetry off` line, never a failed job; the sampler sits
  outside the `max_hours` bound so a killed run still writes its last row; telemetry under
  `<outputs_dir>/telemetry` (pulled), a `TELEMETRY` pointer in the run folder for `status`;
  job-doctor runs **on the host** before the pull (the Mac may lack host-core) and its report is
  pulled beside the telemetry; a red verdict never changes the exit code. W4's spec field is
  **`plan_command`** (`plan` was already the resource-plan dict); sentinel `[plan] nothing to run`.
  Guard fixed on the way: "succeeded but no done marker" passed when any folder was pulled; it now
  ignores `telemetry/` and `plan/`. **W5 landed**: host-core 0.7.0 `gpu_pool` (vibes-model PR
  #109); tecmo on `rig-core@0.22.2`, its `gpu_pool` delegates. Adoption left: install host-core on
  the 5090 from a pinned tag, `host_core` in each repo's hosts.json, tecmo's self-sampling specs
  `"telemetry": "self"`. Next: W3 (trust ladder; pass the stage-2 envelope to job-doctor on burn-in
  and full runs).
- 2026-12-11 09:00 (lead): **released and adopted.** scheduler 0.9.0 (PR #241). The 5090 has no
  GitHub credentials, so host-core 0.7.0 is installed as a uv tool from a wheel built at the tag
  (`git archive host-core@0.7.0` -> `uv build` -> scp -> `uv tool install`), at
  `/home/heygrady/.local/bin/host-core`; a host-core release reinstalls it the same way. Both
  repos' hosts.json name it; both pin scheduler 0.9.0. tecmo's stage/ratings path specs are
  `"telemetry": "self"` (they keep their plan unsampled) and lost their own job-doctor tail.
  **Live:** tecmo `stage-code-snapshot` (Slurm 2223, CPU) sampled by default, judged green at pull
  (`gpu=none booked, not judged`), telemetry and report pulled and verified. Gap: a job under the
  30 s interval has one (final) sample, so `ram_peak=n/a`; harmless for minute jobs, noted.
  W3 (trust ladder) in progress on `feat/scheduler-trust-ladder`.
