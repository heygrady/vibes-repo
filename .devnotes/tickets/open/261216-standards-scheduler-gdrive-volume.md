---
title: "scheduler: portable google-drive volume transport for Colab, tailscale-gpu, RunPod, and Vast.ai"
status: open
track: standards
from: owner (2026-12-16 storage architecture review)
labels: [scheduler, disk, google-drive, colab, portability]
created: 2026-12-16
updated: 2026-12-16
links:
  - 261215-standards-scheduler-host-disk-hygiene.md
  - 261216-standards-scheduler-tailscale-volume-assets.md
---

## Why

We have substantial Google Drive capacity and Colab GPU credits alongside `tailscale-gpu` (and
optionally RunPod/Vast.ai). Today jobs upload from the local machine to each runner separately,
making jobs less portable and pushing scratch onto the local SSD and `tailscale-gpu-volume`.

`google-drive/projects/<repo>/` should act as a first-class portable workspace reachable by every
runner (native mount on Colab, `rclone` on `tailscale-gpu`, RunPod, Vast.ai, and local), under the
**exact same `asset.json`, lease, and budget contract** as local and archive volumes so it never
grows unbounded without monitoring.

## Do

1. Define a `gdrive` transport config in `scheduler.json` / `hosts.json` (`remote`, root
   `projects/<repo>/`, default lease & budget).
2. Add `vibes-scheduler` support for staging compact job inputs (Parquet / WebDataset `.tar`
   shards, never loose small-file trees) to `google-drive/projects/<repo>/inputs/<asset>@<sha12>/`
   and writing job outputs (metrics + chosen checkpoint only) to
   `google-drive/projects/<repo>/runs/<run>/`, using native Drive mount on Colab and `rclone` on
   `tailscale-gpu` / cloud GPU runners.
3. Require every `google-drive/projects/<repo>/*` folder to carry an `asset.json` (designation,
   owner, lease/budget) and add a `status` / `clean --gdrive` (dry-run by default) audit so expired
   scratch and superseded inputs are pruned on schedule.
4. Document the contract in `skills/vibes-store/references/moving.md` and
   `skills/disk-upkeep/references/asset-record.md`.

## Done when

- [ ] One job spec can run on Colab or `tailscale-gpu` reading inputs from and writing outputs to
      `google-drive/projects/<repo>/` without changing the job script.
- [ ] Every folder written under `google-drive/projects/<repo>/` carries `asset.json`, and
      `clean --gdrive --dry-run` reports expired scratch and total GiB.
- [ ] Unit tests cover `rclone` vs. Colab native mount path resolution and `asset.json` tagging.

## Log

- 2026-12-16: filed from the owner's storage architecture review.
- 2026-12-16: landed `gdrive_target`, `gdrive_stage_command`, `gdrive_pull_command`,
  `gdrive_asset_record` (`transports.py`), and `vibes-scheduler gdrive stage|pull` CLI in PR #265
  + PR #266. Remaining: `clean --gdrive --dry-run` audit + `skills/vibes-store/references/moving.md` doc.
- 2026-12-18: domain review (football-scans): Drive access is now done four ways — this ticket's transport (`gdrive_stage/pull`), the env store's Drive tier (`env_store.py`, mount or rclone stub), football-scans' `media_guides_drive.py` (mount wait, pack into the product) and `ocr_paddle.drive` (service account by file id), plus rclone in bash. Make one Drive volume module (vibes-store: mount/rclone/service-account readers, write-temp-then-rename, a parity check) and move the others onto it. Facts measured on Colab: the mount acts as the owner and renames work; the service account cannot create files in My Drive (403 storageQuotaExceeded) but can overwrite the owner's.
