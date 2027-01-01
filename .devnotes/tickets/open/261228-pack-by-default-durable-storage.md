---
title: "Pack-by-default durable asset storage (Drive/GCS/S3/Dropbox): CLI, gates, and skills"
status: open
track: storage
labels: [storage, drive, scheduler, vibes-store, skills, policy]
created: 2026-12-28
priority: high
---

# Pack-by-default durable asset storage: CLI, gates, and skills

Audited across `football-scans` (43 job specs: **23/30** Drive jobs lacked `pack: true`),
`tecmo-super-bowl` (29 job specs: **0/16** Drive jobs had `pack: true`), and
`vibes-repo` / `vibes-model` (`vibes_scheduler 0.37.3`, `vibes_store 0.17.0`).

Loose-file uploads/fetches (~2–3 files/s on Drive; latency & per-request cost on GCS/S3/Dropbox)
caused **20–40 min per stage** of non-compute overhead on `football-scans` Guide Build 2
(`region v28`: 4,186 loose files ≈ 23 min upload + 15 min copy; packing into 1 archive took **15 s**).

## Policy (approved 2026-12-28, Neon review)

1. **Cloud-agnostic framing:** Address all remote stores uniformly via `storage/homes.json` + `rclone` remotes (`Drive` / `GCS` / `S3` / `Dropbox`).
2. **Format hierarchy:**
   - Tabular / vector datasets -> **Parquet shards** (100 MiB–1 GiB, zstd). No loose per-source `*.jsonl`/`*.json`/`*.npz`/`*.npy`/`DONE` trees at rest.
   - Images / binary blobs -> **WebDataset tar shards** (`image_shards`, 100 MiB–1 GiB).
   - Heterogeneous / legacy multi-file job outputs & inputs -> **packed archive (`drive.pack: true` default)**.
   - Loose files allowed only when `file_count < 200` OR `mean_size >= 4 MiB`, or explicit `"pack": false` with `"pack_reason"`.
3. **One canonical pack format in `vibes_store`:** `.tar.zst` shard(s) + `_pack.json` index (member list, sizes, sha256/md5, immutability digest). Upload contract: refuse loose-beside-pack, refuse silent overwrite of changed immutable pack, upload shards first and `_pack.json` **last**, verify checksum / `rclone check`. `vibes_scheduler.drive_pack` becomes a thin wrapper over `vibes_store` (retiring `pack_home.sh` and `job_inputs.py` internals).
4. **Warning / refusal contract (reads & writes, all clouds):**
   - `> 500` loose files -> **WARN** (prints exact pack command).
   - `> 5,000` loose files -> **REFUSE** pre-flight / pre-upload unless `--allow-loose`.
5. **Avoid bloated & repeated fetches:**
   - Store upstream content fingerprints in manifests instead of fetching unused upstream dirs.
   - Collapse overlapping multi-bundle reads into one packed build bundle per run.
   - Gate host caches on `.whole` matching remote `_pack.json` md5.
   - Expose `cache_tar`'s `only=` glob filter as `drive.reads.<name>.only`.
   - Document per-host transfer matrix (`rclone` on 5090/Mac vs Drive API / mounted Drive on Colab L4).

## Tooling work (Wave B1)

- [ ] `vibes_store.cache` CLI verbs (with thin `vibes-scheduler` pass-through):
  - `vibes-store pack <src> --out <dir> [--shard-mib 512]`
  - `vibes-store push <src_or_archive> --to <remote:path> [--extra-homes ...] [--verify]`
  - `vibes-store verify <remote:path>`
  - `vibes-store fetch <remote:path> --to <dir> [--only <glob>] [--cache-key md5]`
- [ ] `vibes_scheduler`:
  - Default `drive.pack` to `true` (require `pack_reason` when `false`).
  - Read-side pre-flight `rclone lsf -R --files-only` check with 500 WARN / 5,000 REFUSE.
  - Expose `drive.reads.<name>.only` partial unpack.
  - `spec_doctor`: require explicit `pack` on `drive.writes`, `fetch_gib` on `drive.reads`, and flag raw `rclone copy|copyto|lsf` in scripts of `drive`-managed jobs.
  - `new.py` templates emit `"pack": true`.
- [ ] `code-rules`: flag committed job specs with `drive.writes` missing `pack`.

## Skills & docs work (Wave B2)

- [ ] `skills/google-drive/SKILL.md`, `references/jobs.md`, `references/troubleshooting.md` (cloud-agnostic framing, pack-by-default, 500/5,000 thresholds, pack CLI, Colab transfer matrix).
- [ ] `skills/vibes-store/SKILL.md`, `references/file-layout.md` (reconcile `_pack.json` vs `cache_pack` tar, canonical `push` recipe).
- [ ] `skills/job-dust-off/SKILL.md` (read-side `>500` loose files check).
- [ ] `packages/scheduler/docs/drive-jobs.md`, `packages/store/docs/homes.md`.
- [ ] Cut release & run `yarn vibes:upgrade` in `football-scans` and `tecmo-super-bowl`.

## Log

- 2026-12-28: filed from `football-scans` / `tecmo-super-bowl` Guide Build 2 audit swarm (`audit-vibes-io`, `audit-fs-jobs`, `audit-tsb-jobs`, `neon-plan`).
