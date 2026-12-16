---
title: "doctor & flow: friendly autofix-first nudges at job/store init and 5% finishing"
status: closed
track: standards
from: owner (2026-12-16 tooling & lifecycle philosophy)
labels: [doctor, scheduler, store, flow, disk]
created: 2026-12-16
updated: 2026-12-16
links:
  - 261215-standards-scheduler-host-disk-hygiene.md
  - 261216-standards-scheduler-local-pull-retention.md
  - 261216-standards-scheduler-gdrive-volume.md
---

## Why

Owner 2026-12-16: prose policy works when friendly tooling guides you to it. Autofix what can be
autofixed (`yarn fmt`, backup scope, `asset.json` scaffolding); reserve linting/doctors for the 5%
finishing checks (efficiency, trust, storage contract, memory contract) with clear fix hints and
zero false alarms; and nudge at **initialization** (first job launch or datasource creation) to
beat sunk-cost bias.

## Do

1. **`vibes-scheduler doctor` (job-init 5% check):**
   - Warn with a concrete fix hint when a training `run_script` stages epochs twice into
     `outputs_dir` (e.g. `cp -r` into `out/epoch-*` plus `checkpoints/`) or pulls all epochs when
     a selector exists.
   - Warn when a `setup_script` hardcodes `UV_LINK_MODE=copy` on a persistent host (host settings
     own `UV_LINK_MODE`).
   - Clear, actionable messages only; zero false alarms on non-training jobs.
2. **`repo-doctor storage` / `vibes-store` (datasource-init check):**
   - Warn when a new or growing folder under `.local/` or `.archive/` holds a loose small-file
     tree (e.g. > 500 loose `.json`/`.txt`/`.png`/`.jpg` files), nudging toward Parquet (zstd) for
     tabular/round data or WebDataset `.tar` + Parquet index for images.
   - Offer `--init` / autofix scaffolding for missing `asset.json` on `.local/work/*` folders.
3. **`vibes-flow` (finish-ceremony nudge):**
   - When expired local `scratch` exceeds a quiet threshold (e.g. > 1 GiB), print one actionable
     line pointing to `yarn repo-doctor storage --expire --apply` (never blocks commits).

## Done when

- [x] `vibes-scheduler doctor` flags double-staged training pulls and `UV_LINK_MODE=copy` with
      zero false alarms across customer job specs.
- [x] `repo-doctor storage` flags loose small-file trees with a concrete format nudge.
- [x] `vibes-flow` prints a single non-blocking expiry nudge when expired scratch > 1 GiB.

## Log

- 2026-12-16: filed from the owner's tooling and lifecycle principles.
- 2026-12-16: completed across PR #265 (`vibes-scheduler doctor` + `vibes-flow` finish nudge) and
  PR #266 (`repo-doctor storage` `storage-small-files` warning + `--init` autofix); closing.
