---
title: "scheduler: portable jobs, one contract between a job and its host"
status: open
track: standards
from: owner (2026-12-21)
labels: [scheduler, portability, google-drive, colab]
created: 2026-12-21
updated: 2026-12-21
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
