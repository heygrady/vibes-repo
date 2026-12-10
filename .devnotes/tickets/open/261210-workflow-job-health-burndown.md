---
title: "Job-health burndown: no needless runs, no wasteful runs, across four repos"
status: open
track: workflow
created: 2026-12-10
updated: 2026-12-10
---

Owner (2026-12-10): "Get this organized and let's plan out how we will burn this down
systematically. We don't want to lurch ahead and we don't want to stop short. [...] recent work
lost more than 48 hours of wasted time due to model jobs that ran when they didn't need to or used
resources inefficiently."

This is the umbrella. It holds the order and the exit test; each wave's work lives in the ticket
named for it, in the repo that owns the code (`cross-repo` skill). Consumers carry a pointer here.

## Where the 48 hours went (tecmo logs, 2026-12-05 to 12-09)

1. **Ran when it didn't need to.** A rebuild recomputed about 14 h of unchanged finder and linker
   work. `--reuse-from`, `--dry-run` and the generic engine (`stage-receipts/step_reuse.py`) landed
   after, but no producer declares a step version yet, `--rerun-from` is still the escape hatch,
   and `FRESH` in `ratings_path_steps.py` still deletes train and hybrid output.
2. **Ran inefficiently.** VRAM spillover on WSL2 (GPU workers sized on total, not free, VRAM),
   a fill thrashing inside its 16G cgroup for 10 min before a human cancelled it, and GPU steps
   below 70% utilization (`261207-batched-inference-by-default`).
3. **Noticed late.** Nothing samples a job or reads its health automatically: tecmo's job
   scripts each write their own `samples.txt`; `host-core job-doctor` exists but nothing calls it.

## What exists (verified 2026-12-10)

- Policy: `skills/work-loop/references/job-health.md` (stages 0-3, trust ladder, six signatures),
  in `@heygrady/vibes-repo-skills@0.17.0`.
- `host-core@0.5.0` (vibes-model): `gpu_parallelism`, `gpu_memory_fraction`, `cap_cuda_memory`,
  `pool_size`, `job_doctor` and its CLI. `bounded.assert_flat` is in rig-core, not host-core.
- `vibes-scheduler@0.7.1`: run, pull, stop, clean, status, booking, health. No telemetry, no
  job-doctor, no trust record.
- Pins: football-scans skills `^0.16.21`, tecmo `^0.16.17`; tecmo's `host-core` is pinned to the
  `rig-core@0.20.0` tag (pre-0.5.0); football-scans has no `host-core` pin.

## The waves

Each wave ends green and released before the next one leans on it. A wave may overlap the next
only where it touches different code.

### Wave 0 — Put the policy in force (small, today)

- football-scans and tecmo: `yarn vibes:upgrade` (skills 0.17.0, `job-health.md` linked).
- tecmo: repin `host-core` to the `host-core@0.5.0` tag in every member that names it (8
  pyprojects); football-scans `tools/rented-gpu`: add the pin.
- `job-health.md`: say `rig_core.bounded.assert_flat`; align the sixth signature with the analyzer
  (`rate_regression` covers stall/zombie, or the doc names both).
- Interim rule until wave 3 ships: no corpus run without its `--dry-run` reuse plan pasted in the
  ticket and a Stage 1 smoke logged (AGENTS.md "Prove small, bank fixes, run once" already asks
  for this; the waves make it mechanical).

### Wave 1 — Never recompute an unchanged step (the 14-hour hole; tecmo)

Ticket: tecmo `261207-stage-and-ratings-path-reuse-unchanged-steps` (with
`261130-receipts-and-reuse-domain` for the code-hash sweep).

- Every producer in `stage_path_reuse.READS` and `ratings_path_reuse.READS` declares a
  `version`; the engine already compares it. Remove `--rerun-from`.
- tecmo `261207-steps-resume-finished-work`: per-source skip in links, mentions, chain-groups,
  chain-questions, packets; retire `FRESH`; the "kill at 90%, rerun" fixture proof.
- Done when: `--dry-run` at head says "all reused" for both paths; bumping one step's version
  plans only that step and its downstream; the kill-and-rerun proof is logged.
- Stage path first. tecmo's active `feat/ratings-v6-tsb-generator` session retires
  `packages/production-ratings` and the legacy cascade (tecmo
  `261210-tsb-ratings-model-package-and-legacy-retirement`, pass 5), so the ratings path gets
  versions only on the steps that survive it; ask that session which, rather than versioning code
  about to be deleted. Declare the work on the track's Now before editing the reuse files.

### Wave 2 — Size every GPU job on free VRAM (tecmo, football-scans)

- tecmo: `map_sources` callers pass `vram_share` or call `host_core.gpu_parallelism`
  (`span-models/item_linker/serve.py`, `chain-model/annotator/decide.py`,
  `scouting-report-mining/stage_c/identity_fill.py`); `maverick_coref_run.sh:11` reads
  `memory.free` (it reads `memory.total`); `linker_stage_d_build14_run.sh` gets the free-VRAM check.
- football-scans: replace `tools/rented-gpu/jobs/gpu_vram.py` and the bash check in
  `region_v23_train_run.sh` with `host-core gpu-parallelism`; close
  `261120-rented-gpu-oom-beside-region-job` if admission covers it (a chunk waits rather than OOMs).
- Done when: `grep memory.total` and hard-coded GPU worker counts are gone from job launchers in
  both repos, or each remaining one says why.

### Wave 3 — The scheduler watches every run (vibes-repo `packages/scheduler`)

New ticket here, filed when wave 2 is underway: `261210-standards-scheduler-job-health`.

- A 30 s sampler on the host writes `telemetry.jsonl` beside the run (CPU, RAM, swap, GPU util,
  VRAM free, disk I/O, a unit-rate hook the job reports through); retires the per-script
  `samples.txt` writers in tecmo's `tools/rented-gpu/jobs/*.sh`.
- `host-core job-doctor` runs on `status` and at finish; a sustained signature makes `status`
  red and names the recovery row.
- `job-trust.json` per job spec (`untrusted` → `provisional` → `trusted`, demoted on a code or
  config change by spec digest); `run` of an `untrusted` job's full delivery needs a Stage 1 and
  Stage 2 record, or `--skip-ladder "<reason>"`, which is written into the run.
  *Provisional (lead, 2026-12-10): a hard gate with a recorded override, not a warning; warnings
  are what we had. Correct it if it proves fussy.*
- Release the scheduler (the changelog picks the version) and bump both consumers.
- Done when: one real football-scans job and one tecmo job each run through `vibes-scheduler`
  with telemetry, job-doctor green at finish and a trust record.

### Wave 4 — The long tail, by value (sequence after the exit test)

- `.local` SWR hot-cache helper (host-core: plumbing), then the cold `.archive` readers that
  `disk_hammering` flags move onto it.
- Throughput: tecmo `261207-batched-inference-by-default` and `261207-parallel-sources-by-default`
  (GPU ≥ 70% on stage and ratings steps).
- Launcher: tecmo `261116-gpu-host-tecmo-jobs` S-1/S-2 remainders; football-scans
  `261120-rented-gpu-share-weights-across-chunks`.
- Cascade: vibes-model `261207-cascade-planning-shared-tooling` (waits on wave 1 by its own terms).
- Data releases and model compliance (not job health; stay on their own tracks, listed so nothing
  is lost): tecmo `261130-model-packages-compliance`, `261206-label-datasets-off-the-archive`;
  football-scans `261204-block-store-vibes-store-adoption`; vibes-model
  `261205-model-package-data-releases`, `261130-host-core` follow-ups; vibes-repo
  `261205-skills-vibes-store-data-releases`.

## Exit test (when this umbrella closes)

The next real tecmo corpus delivery (stage path or ratings path) runs with: its `--dry-run` reuse
plan in the ticket showing only changed steps, Stage 1 and Stage 2 records, scheduler telemetry,
job-doctor green at finish, and GPU steps admitted on free VRAM. Waves 0-3 done; wave 4 items
each have an owner track and a place on a board.

## Log

- 2026-12-10: filed from the owner's handoff notes; state verified against the code (lead).
