---
title: "Drive as the one home, budgets that hold on every disk, and jobs that run on any host"
status: open
track: standards
from: owner (2026-12-25)
labels: [storage, google-drive, disk, scheduler, portability]
created: 2026-12-25
updated: 2026-12-25
links:
  - ../../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md
  - ../../projects/09-portable-jobs/README.md
  - 261221-scheduler-portable-jobs.md
  - 261218-standards-remote-storage-doctor.md
  - 261111-standards-archive-drive-policy.md
---

## Why

Owner, 2026-12-25: "Biggest worry: disk continues to grow unbounded on the 5090 and the Mac and the
Google Drive". And: "for any job I could say: run it on an L4; switch it to runpod; use the 5090 then;
it's ok, run it on the mac". "Let's burn this down unless there is missing policy we need to define."
The policy is ADR 0006.

## Done when

Storage:

- [ ] A. The storage check reads Drive from the Mac, reports trash, same-name folders and budgets, and runs daily for
      the Mac, the 5090 and Drive.
- [ ] B. Practice runs on a host go after a day; `keep` without a budget on a host is an error; a repo over budget is
      refused new work there.
- [ ] C. The Mac's nightly expiry files and removes a folder past its lease even when code names it, and the reader
      can fetch it back.
- [ ] D. The 5090 is inventoried, sole copies are on Drive, and it is under budget.
- [ ] E. football-scans and tecmo read nothing from the USB archive; every folder there is on Drive, checked by md5.
- [ ] F. The skills (`google-drive`, `disk-upkeep`, `local-upkeep`, `archive-upkeep`, `vibes-store`) say what 0006 says.

Jobs:

- [ ] G. A job declares a tier (`cpu`, `gpu`, `l4`, `3090`, `5090`, `h100`: the smallest card that will do) and a host
      declares what it is; `where` and `run` match them.
- [ ] H. RunPod is a host kind: book, run, file on Drive, end. Booking spends money and asks every time.
- [ ] I. One real job runs from one spec on the 5090, a Colab L4 and this Mac (project 09, phases 2 and 3).
- [ ] J. Every live job in football-scans and tecmo declares its needs; finished one-offs are deleted from git's tip.

## The owner's to decide

- Deleting anything whose only copy is on the 5090 or the USB archive (nothing is, without a list and a yes).
- Booking a pod, and placing a Drive login on it.
- stock-vibes, webgpu-torch-experiment, personal folders and a Time Machine volume also live on the USB drive.

## Log

- 2026-12-25: filed with ADR 0006 after a survey of the four places.
