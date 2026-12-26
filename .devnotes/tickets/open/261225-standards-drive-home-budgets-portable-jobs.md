---
title: "Drive as the one home, budgets that hold on every disk, and jobs that run on any host"
status: open
track: standards
from: owner (2026-12-25)
labels: [storage, google-drive, disk, scheduler, portability]
created: 2026-12-25
updated: 2026-12-26
links:
  - ../../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md
  - ../../projects/09-portable-jobs/README.md
  - 261221-scheduler-portable-jobs.md
  - ../closed/261218-standards-remote-storage-doctor.md
  - ../closed/261111-standards-archive-drive-policy.md
---

## Why

Owner, 2026-12-25: "Biggest worry: disk continues to grow unbounded on the 5090 and the Mac and the
Google Drive". And: "for any job I could say: run it on an L4; switch it to runpod; use the 5090 then;
it's ok, run it on the mac". "Let's burn this down unless there is missing policy we need to define."
The policy is ADR 0006.

## Done when

Storage:

- [x] A. The storage check reads Drive from the Mac, reports trash, same-name folders and budgets, and runs daily for
      the Mac, the 5090 and Drive.
- [x] B. Practice runs on a host go after a day; `keep` without a budget on a host is an error; a repo over budget is
      refused new work there.
- [x] C. The Mac's nightly expiry files and removes a folder past its lease even when code names it, and the reader
      can fetch it back.
- [ ] D. The 5090 is inventoried, sole copies are on Drive, and it is under budget.
- [ ] E. football-scans and tecmo read nothing from the USB archive; every folder there is on Drive, checked by md5.
- [x] F. The skills (`google-drive`, `disk-upkeep`, `local-upkeep`, `archive-upkeep`, `vibes-store`) say what 0006 says.

Jobs:

- [x] G. A job declares a tier (`cpu`, `gpu`, `l4`, `3090`, `5090`, `h100`: the smallest card that will do) and a host
      declares what it is; `where` and `run` match them.
- [ ] H. RunPod is a host kind: book, run, file on Drive, end. Booking spends money and asks every time.
- [x] I. One real job runs from one spec on the 5090, a Colab L4 and this Mac (project 09, phases 2 and 3).
- [ ] J. Every live job in football-scans and tecmo declares its needs; finished one-offs are deleted from git's tip.

## The owner's to decide

- Deleting anything whose only copy is on the 5090 or the USB archive (nothing is, without a list and a yes).
- Booking a pod, and placing a Drive login on it.
- stock-vibes, webgpu-torch-experiment, personal folders and a Time Machine volume also live on the USB drive.

## Log

- 2026-12-25: filed with ADR 0006 after a survey of the four places.
- 2026-12-25: scheduler 0.34.0, store 0.12.0, repo-doctor 0.30.0 and skills 0.28.0 released (PR #308) and pinned in
  football-scans and tecmo. First 5090 pass with the new rules: 125 trial runs, 71.5 GiB (651 to 580 GiB used).
- 2026-12-25: owner: "Let's try to retire the legacy stuff that is superceded". 163 of football-scans' 206 job files and 18
  of tecmo's 45 are deleted. New rule in the skills: one spec per purpose, the version is a value, and a replaced job goes
  with the data only it read.
- 2026-12-25: H (RunPod) is built and tested against a fake; no real pod has been booked.
- 2026-12-25: `cache file --unfiled` runs each night before `evict`: after `.archive` becomes a cache, what programs write
  there would otherwise stay on the Mac and never reach Drive.
- 2026-12-25: **I is done.** tecmo's `card-join-scores` ran from one spec, under one trust key, on the 5090 and the Mac
  (12-22) and the Colab L4 (today, 2.5 min). On the 299 or 300 shared units the winner differs in at most one, and no
  probability by more than 0.02. football-scans' `block-type-full-gbm` ran unchanged on the Mac too; its 5090 smoke is
  queued. Two gaps found: the job doctor blamed a job for the Mac's older swap (fixed in vibes-model, host-core, not yet
  released), and a Colab run is counted green unjudged, because its host entry names no `host_core`.
- 2026-12-25: the 5090 went from 573 to about 480 GiB and has a ceiling of 500 in both projects (`host_budget_gib`), to
  be lowered to 400 as the listed folders go (tecmo 261215-disk-keeps-refilling).
- 2026-12-25: a check of every file on both USB folders against the shipping plan found one hole: football-scans' raw OCR
  (`ocr/`, only copy). It is queued. Rule for the next move: compare the whole listing with the plan before calling it
  complete, and list what stays behind.
- 2026-12-26: owner: "10gb per project (per project/*/)". In ADR 0006; the nightly pass names each project folder over it,
  with its biggest folders. tecmo is at 41.7 GiB (from 94) and football-scans at 39.9; each has a ticket with what is left
  (`261226-ten-gib-on-this-mac.md` in both).
- 2026-12-26: E, second gap: folders whose names are joined at run time. 243 football-scans units and three tecmo corpus
  releases copied and checked. Report: `261226-football-scans-archive-upkeep-usb-to-drive.md`.
- 2026-12-26: on `docs/drive-cache-in-use`, for the next release: `fetch --until`, several folders filed at a time, and
  `host rm` no longer blocked by links between the folders it is deleting.
- 2026-12-26 08:30 (claude): the first nightly pass with the new steps ended at 08:25, almost four hours after it began; the trim was most of it (fixed: PR #314, store 0.15.1). Still to do here: the pass says `FAILED: <repo>-cache`, with a notification, when a cache is over its budget only because everything in it was used in the last 12 hours or is held. That is expected after a busy evening: say it on the cache's line, and keep `FAILED` for a trim that could not check Drive.
- 2026-12-26: closed into this ticket, with what was still open:
  - 261216-local-pull-retention: tecmo's `.local/work/gpu-host` stays within its leases with no hand deletes for two weeks.
  - 261216-gdrive-volume: one job spec reads and writes `projects/<repo>/` on Drive unchanged on Colab or a GPU host (G, I); every Drive folder there carries `asset.json` and a dry run reports expired scratch and total GiB; tests cover rclone against Colab mount paths and the tagging.
  - 261111-archive-drive-policy: the `layer-store` skill (vibes-model) says nothing on Time Machine backup scope for immutable packages.
