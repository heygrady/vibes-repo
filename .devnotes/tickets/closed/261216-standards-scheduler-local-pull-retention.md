---
title: "scheduler: pulled outputs on the Mac are removed when their lease expires"
status: closed
track: standards
from: owner (tecmo-super-bowl 2026-12-15 disk warning)
labels: [scheduler, disk, storage-doctor]
created: 2026-12-16
updated: 2026-12-26
links:
  - tecmo-super-bowl .devnotes/tickets/open/261215-disk-keeps-refilling.md
  - 261215-standards-scheduler-host-disk-hygiene.md
---

## Why

`vibes-scheduler pull` writes each job's outputs to the job's `download_to` (tecmo:
`.local/work/gpu-host/<job>/`) with an `asset.json` of designation `scratch` and a lease
(`who: vibes-scheduler pull`, `why: job output; the doctor decides at expiry`, `until` 2-7 days).
Nothing acts at expiry: `yarn repo-doctor storage` in tecmo reported 0 findings on 2026-12-15
while pulls whose leases ended 2026-12-06 still held ~5 GiB, and ~10 GiB of new pulls landed in
three days. This is the Mac-side twin of `261215-standards-scheduler-host-disk-hygiene` (the 5090).

## Do

1. `repo-doctor storage` reports every `asset.json` whose lease has expired (path, GiB, `until`),
   as a finding.
2. A retention command (`vibes-scheduler clean --local` or `repo-doctor storage --expire`) deletes
   expired `scratch` pulls, skipping anything a registry/lock or a live ticket names, a symlink, or
   anything holding weights unless `--include-weights`; prints GiB freed. Dry run by default.
3. Document the lease semantics in the disk-upkeep skill (`references/asset-record.md`).

## Done when

- [x] The doctor lists expired leases; the retention command removes them (dry run first).
- [ ] tecmo's `.local/work/gpu-host` stays within its leases with no hand deletes for two weeks.

## Log

- 2026-12-16: filed from tecmo-super-bowl's disk investigation.
- 2026-12-16 (`feat/scheduler-disk-hygiene`): fixed nested `asset.json` discovery under `/*` scratch containers (`packages/repo-doctor/src/storage/check.ts`), added `repo-doctor storage --expire` (dry-run by default; `--apply`, `--include-weights`; skips symlinks, sole copies, and `registry.lock.json` weights) in `expire.ts` + `commands/storage.ts`, documented in `skills/disk-upkeep/references/asset-record.md`, and added `tests/storage/expire.test.ts` (22/22 storage tests pass).
- 2026-12-25: leases alone were not enough: 12 GB of trial weights reached tecmo's pulls in three days, all inside their leases. The scheduler drops a trial's weights on the host before the pull (`keep_trial_weights` opts out; only inside the run's own folder), and `drive.brings` lets a training job file on Drive while its metrics still come home. Waits for a release; then tecmo bumps its pin and moves its training jobs to `drive`.
- 2026-12-25: released as scheduler 0.33.0 (PR #307). Consumers bump, then convert their live jobs: `261225-jobs-straight-to-drive` in tecmo-super-bowl and football-scans.
- 2026-12-26: closed, superseded by 261225-standards-drive-home-budgets-portable-jobs (nightly expiry, budgets); its open box is carried there.
