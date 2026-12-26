---
title: "scheduler: portable google-drive volume transport for Colab, tailscale-gpu, RunPod, and Vast.ai"
status: closed
track: standards
from: owner (2026-12-16 storage architecture review)
labels: [scheduler, disk, google-drive, colab, portability]
created: 2026-12-16
updated: 2026-12-26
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
- 2026-12-18: one Drive volume module landed on feat/drive-volume: `vibes_store.drive` (`volume(mount=, remote=, path=)`, `from_spec`; `DriveVolume` with `exists`, `ls`, `read_bytes/read_json`, `write_bytes/write_json` (temp then rename on a mount; `rcat`/`copyto` through rclone), `copy_in/copy_out`, `delete`, `copy_in_command/copy_out_command`, `parity`; `wait_for_mount`) and `vibes_store.drive_sa.ServiceAccountReader` (read-only, by file id, google-auth imported on use); docs `packages/store/docs/drive.md`. Moved: `transports.GDriveTarget.volume()` behind `gdrive stage|pull` (same printed commands), the env Drive tier (`env_store.Tier` over a volume; `RcloneTier` gone; `drive.py` staged on the host as `vibes_drive.py`), `storage.rclone_rows`. vibes-scheduler now depends on vibes-store: a consumer bumping the scheduler pin adds a `vibes-store` git source. Football-scans callers to move later (not edited): `tools/media-guides/src/media_guides/drive.py` (rclone lsjson with md5 hashes and `--include`, `move`/`moveto` push; needs `ls(hashes=, include=)` and a move verb in drive first), `tools/rented-gpu/jobs/media_guides_drive.py` + `media_guides_run.sh` (mount wait -> `wait_for_mount`, same "waiting for Drive mount" phrase), `packages/ocr-paddle/src/ocr_paddle/drive.py` (-> `ServiceAccountReader`), rclone in `tools/rented-gpu/jobs/media_guides_long.sh` and `media_guides_chunks.sh` (copy/check/sync on the Mac -> `copy_in` + `parity`). Remaining here: `clean --gdrive --dry-run`, `references/moving.md`.
- 2026-12-26: closed, superseded by 261225-standards-drive-home-budgets-portable-jobs (Drive as the home, jobs on any host); its open boxes are carried there.
