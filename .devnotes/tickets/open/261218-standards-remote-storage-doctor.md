---
title: "storage doctor for every volume: host (5090) and google-drive records, budgets enforced, keep rows sized"
status: open
track: standards
from: owner (2026-12-18, football-scans storage overhaul domain review)
labels: [repo-doctor, scheduler, disk, google-drive, storage]
created: 2026-12-18
updated: 2026-12-18
links:
  - 261215-standards-scheduler-host-disk-hygiene.md
  - 261216-standards-scheduler-gdrive-volume.md
  - 261218-scheduler-env-cache.md
---

## Why

Budgets are declared everywhere and enforced almost nowhere. `repo-doctor storage` reads only the
Mac's `.local/` and `.archive/`. On the 5090 and on Drive, `asset.json` budgets are written (by
hand, 2026-12-18: all 32 of football-scans' `shared/` folders, Drive's `cache/` 50 GiB) and read
by nobody except the scheduler's env eviction. tecmo's 108 GB version pile sat on the 5090 under
`stage-d1-state/.archive` with a whole-folder `keep` record and no budget; nothing looked inside.
A 94 GB crop cache had no record at all, and 73 GB of it was unreachable after a key change.

## Do

1. One check for remote volumes (`repo-doctor storage --volume host:<name>` /
   `--volume gdrive`, or `vibes-scheduler storage`; pick the home by where the volume config
   lives): walk `projects/<repo>/` (host: the host root's repo folder and its `shared/`; Drive: the
   mount or rclone), read each `asset.json`, and report the Mac check's findings there:
   undesignated folders, expired leases, caches over budget, scratch past lease.
2. `keep` rows carry a size and a `budget_gib` or `versions: current+previous`; a keep row with
   neither is a warning, and one that grew past its recorded size by 2x is red (the pile case).
3. Autofix caches over budget (oldest-unused first, the env store's rule) and expired scratch, with
   the safe-delete guard (`261215`), never `keep`.
4. Run it after every job on the host (beside `clean`), and from the Mac on demand.

## Done when

- [ ] A host folder with no record, a cache over budget, and a keep row with no budget each show
      in the report with their size, on the 5090 and on Drive.
- [ ] Fast tests on a fake host and a fake mount.

## Log

- 2026-12-18: filed from the football-scans domain review (domain 2).
