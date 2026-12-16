---
title: "scheduler: tailscale-volume shared asset home (avoid duplicating replicas onto tailscale-gpu-volume)"
status: closed
track: standards
from: owner (2026-12-16 storage architecture review)
labels: [scheduler, disk, tailscale-volume, assets]
created: 2026-12-16
updated: 2026-12-16
links:
  - 261215-standards-scheduler-host-disk-hygiene.md
  - 261216-standards-scheduler-gdrive-volume.md
---

## Why

Today `vibes-scheduler assets push` copies every read-only asset replica onto the `tailscale-gpu`
host's local NVMe (`tailscale-gpu-volume`), which grew to 100+ GB of duplicated read-only datasets
and models. When a `tailscale-volume` (Tailscale SMB/SFTP shared archive, organized as
`tailscale-volume/projects/<repo>/`) is mounted on both the local machine and `tailscale-gpu`,
read-only assets can be read directly from the mounted volume—keeping `tailscale-gpu-volume` for
hot NVMe scratch, active training I/O, and shared caches only.

## Do

1. Support an optional `tailscale_volume` mount root in host settings (`hosts.json`) so an asset
   whose source lives under `tailscale-volume/projects/<repo>/` resolves directly to its mounted
   path on `tailscale-gpu` (verified by `MANIFEST.sha256` / `VERIFIED`, mounted read-only only when
   a job reads it) without rsyncing a second copy onto `tailscale-gpu-volume`; jobs may also write
   verified outputs directly to `tailscale-volume/projects/<repo>/` when declared.
2. Keep local NVMe replica push (`assets push`) as an explicit opt-in per asset (`"hot_copy": true`)
   for assets that require local NVMe IOPS (e.g. SQLite WAL or high-random-read training data).
3. Enforce the `projects/<repo>/` + `asset.json` contract on `tailscale-gpu-volume` in `status`
   and `clean`.

## Done when

- [x] A read-only asset on `tailscale-volume` is mounted/resolved directly by `vibes-scheduler` on
      `tailscale-gpu` with zero local replica duplication.
- [x] `hot_copy: true` still pushes a verified local replica when NVMe speed is needed.
- [x] Unit tests cover both direct `tailscale-volume` resolution and `hot_copy` fallback.

## Log

- 2026-12-16: filed from the owner's storage architecture review.
- 2026-12-16: implemented `Host.tailscale_volume`, `transports.resolve_tailscale_asset`, and wired
  `Ctx.resolved_asset_env` / `Ctx.resolved_asset_check` in `host.py` (PR #265 + PR #266); closing.
