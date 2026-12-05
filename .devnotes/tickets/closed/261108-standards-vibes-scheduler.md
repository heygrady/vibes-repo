---
title: "vibes-scheduler: portable jobs and asset sync across local, the 5090, RunPod and CI (decisions settled 2026-11-09; two domains)"
status: closed
track: standards
created: 2026-11-08
updated: 2026-12-04
---

Why: "The barrier is making it easy to schedule jobs and being able to write portable jobs that run local or on tailscale or on runpod based on your mood at the moment rather than some invisible constraint."

The plan is drafted in [project 05-vibes-scheduler](../../projects/05-vibes-scheduler/README.md): environments, job contract, assets, inventory, roadmap. Draft only; no scheduler code until the owner has read it.

## Done when

- [x] The owner reads the plan and answers the seven decisions in the project README.
- [x] Phase 1 tickets are filed in football-scans (phase 1 ran there, 2026-11-08).
- [x] The phase 2 package ticket is filed here (overtaken: `packages/scheduler` was built directly, 0.4.2; the remaining gaps are their own tickets).

## Log

- 2026-11-08: plan drafted; red found (Mac disk 19 GiB free, single-copy archive, nothing on HF, two diverged gpu_host.py copies); see the README's Red section.
- Owner to decide: the seven decisions in the README (prefer-5090 threshold; where the block store is built; shared host asset root; second copy of the record; the Marker background queue's home; scheduler home; local budget numbers).
- 2026-11-08 evening: owner, "This makes sense. I think we start on it. I have not reviewed the seven decisions and we should proceed provisionally and check if things seem fishy or short-sighted." Phase 1 started in football-scans (261108-repo-scheduler-phase-1). Decisions taken provisionally (README table): 1, 5, 6 held; 2, 4, 7 held with notes; 3 changed (`~/gpu-jobs/assets/<asset>/<version>/`, owner in the registry: ownership moves). Correction: HF is not unused (heygrady/best-blocks-model, judge v5, dataset v3). Findings in [phase-1.md](../../projects/05-vibes-scheduler/phase-1.md).
- 2026-11-09: reworked per the rubric review: **needs research: is storage and jobs one domain or two?** The owner asked it ('Is storage and jobs one thing or still a mixed domain?'). Likely two: asset storage (local, archive, HF; the ops skills and `pkg-doctor storage`) and job scheduling (environments, the job contract, queues, process lifecycle). Answer before phase 2, with which repo owns each (domain-split watch: watch, tip at phase 2; it is closed, this ticket carries the trigger). Phase 1 runs in football-scans and is theirs.
- 2026-11-09: owner answered all seven (README, "Owner answers"): 1, 3, 4, 7 confirmed; 2 is football-scans' decision, made with care (the 5090 is fine for now, a poor permanent home for the store); 5 widened, Mac jobs move to the 5090 by default and a job that cannot move is a bug; 6 settles the research question: storage and jobs are two domains, two packages (repos later). HF is the system of record for weights and label datasets; the archive volume only if an asset needs a second copy. Pointer on football-scans' phase-1 ticket for 2 and 5.
- 2026-11-16: owner (two launchers now, "Yes. Please fix"; per-repo jobs stay, scheduling tools move here): phase 2a stage 1 built on `feat/scheduler`: `packages/scheduler` (`vibes-scheduler`, stdlib) with the launcher machinery of football-scans and tecmo, S-2 solved by agent forwarding for the environment build (proved on the host), tests with a fake host. Survey, comparison, classification, dead code and the stage 2 plan: [consolidation.md](../../projects/05-vibes-scheduler/consolidation.md). Stage 2 (both repos adopt, copies deleted) waits for the lead's go and a release.
- 2026-12-04: closed (completed). Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)): the owner answered all seven decisions, `packages/scheduler` exists (`vibes-scheduler` 0.4.2), the two open boxes are overtaken. Remaining scheduler gaps: [pull-state-reset](../open/261118-scheduler-pull-state-reset.md), [workspace-uploads](../open/261130-scheduler-workspace-uploads.md), [self-resume and ghost jobs](../open/261203-scheduler-self-resume-and-ghost-jobs.md).
