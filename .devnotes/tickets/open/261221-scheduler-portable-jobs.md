---
title: "scheduler: portable jobs, one contract between a job and its host"
status: open
track: standards
from: owner (2026-12-21)
labels: [scheduler, portability, google-drive, colab]
created: 2026-12-21
updated: 2026-12-25
links:
  - ../../projects/09-portable-jobs/README.md
  - 261216-standards-scheduler-gdrive-volume.md
  - 261218-standards-scheduler-queue-jobs.md
---

## Why

Owner, 2026-12-21: "We need a job host adapter or something like it so that we have a simple contract
for our hosts and moving jobs between supported hosts is easy." Plan, evidence and lists:
[project 09](../../projects/09-portable-jobs/README.md).

## Approved

Phases 1 to 4 with small card-join trials on the 5090, Colab L4 and the Mac (owner, 2026-12-21).
Phase 5 (conversions, deletions, pod logins) and phase 6 go back to the owner first.

## Done when

- [x] 1. Jobs state needs, hosts state facts, `run` refuses a misfit before uploading, `where` lists the hosts.
- [ ] 2. Card-join scoring runs from one spec on the 5090 and an L4, through the `drive` section.
- [ ] 3. This Mac is a `local` host; the same files pass there; one smoke per host kind and accelerator.
- [ ] 4. `vibes-scheduler new`, `$JOB_LIB`, and the two doctor findings.
- [ ] 5. Tiers: a job declares the smallest card that will do, `where` shows it, and the live specs carry one.
- [ ] 6. A real job runs on a RunPod pod booked with `--book`, files to Drive, and the pod is gone after.

## Log

- 2026-12-21: phase 1 built. 226 real specs in four repos matched in every mode: no refusal on a job's
  own host, no trust key moved. `where` cannot see a path fixed to one machine: stage-path and
  ratings-path need a `not_on` when tecmo's pin moves.
- 2026-12-21: phases 3 and 4 built; proved with a throwaway repo and a stub Drive. Boxes stay open: no
  real job has run on the Mac and none made by `new` has run on two hosts. Trust on the real files:
  no job lost it on a host it has used (football-scans 15 pairs, tecmo 60).
- Known limit on `local` and ssh: at `max_hours` a child that made its own session can outlive the run.
- Phase 2 waits for tecmo's live L4 scoring run and its scheduler pin (0.25.2), and for a healthy, free
  5090 (its GPU crashed at 16:14).
- 2026-12-21: first real job on the Mac, from tecmo's `card-join-scores.json` (made by `new`, branch
  `feat/card-join-portable`): smoke, burn-in and all of `coach-2`, read from and filed on Drive with
  `"rclone_remote": "gdrive,root_folder_id=root"`. 230 s for 8,240 cases (an L4: 60 s), 1 GiB of memory.
  Against the L4: probabilities within 0.0134, 2 cross 0.5, 16 near-tied tops differ. Found and fixed: `~` in
  a local host's `host_core`, `uv_cache_dir` and `hf_home` was not expanded; the docs did not say
  `--no-config`. The 5090 and L4 runs are left.
- Cleanup on `local` runs only after a job (runs 7 days, 2 environments per recipe or 14 days, Drive
  inputs 7 days, the last only when a `drive` job runs). Since 0.30.0 `clean` empties Drive inputs too,
  and a daily pass (04:30) runs it for each `local` host.
- 2026-12-25: tiers built (`host.tier` on jobs and hosts, `new --tier`, the `where` table, a refusal names the
  hosts that fit). 243 real specs in football-scans and tecmo, compared with the old code on every host and
  mode: same fits, requests and trust keys; adding a `tier` alone moves no key. **Order:** pin the consumer
  to this release first, then add tiers, since an older version would count `tier` in the key.
- 2026-12-25: `kind: runpod` built against a fake (`docs/runpod.md`). No pod has been booked: box 6 needs the
  owner's key, a yes to a price and a Drive login. `docs/portable-jobs.md` is the page to read first.
- 2026-12-25: `doctor` also warns about a host's own path and a container that only some hosts run: 168 of
  198 football-scans jobs, 8 of 45 in tecmo.
- 2026-12-25: `host.system` built: Debian packages by name in place of a container that only installed them
  (an image on the 5090, apt on Colab and pods, a check on the Mac). In memory, 161 of football-scans' 162
  container jobs convert and then fit every Colab card; `doctor` prints the list for each. Not run on a real
  machine. A converted job has a new trust key, so it owes a smoke and a burn-in.
- 2026-12-25: `doctor` warns, and `where` shows `?` in place of `yes`, for a job whose `env` or `requires`
  reads a `/workspace` folder that nothing in the job provides (`leftovers.py`); `run` does not refuse. 24 of
  football-scans' 198 jobs, 11 of them live `drive` jobs that read `/workspace/r6-base`; none of tecmo's 45.
- Open: the football-scans conversion (`system`, `tier`, the `model-inputs` asset on every host).
