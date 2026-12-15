---
title: "scheduler: host disk hygiene"
status: open
track: standards
from: owner
labels: [scheduler, disk, gpu]
created: 2026-12-15
updated: 2026-12-15
---

## Why

The 5090 host (ssh heygrady@5090-wsl) reached 92% full on 2026-12-15 (79 GB free of 1007 GB).
Customers: tecmo-super-bowl and football-scans. Causes:

1. About 22 football-scans job setup scripts set `UV_LINK_MODE=copy` (a RunPod-era setting), so
   every venv under `shared/` was a full copy of torch/CUDA/vLLM (5-11 GB each) and the uv cache
   held the same bytes again. Both repos' job scripts now set `UV_LINK_MODE=hardlink`
   (2026-12-15, uncommitted); a smoke test showed 2 links per file, and uv falls back to copy by
   itself across filesystems. The scheduler should own this setting, not every job script.
2. `uv cache prune` keeps whatever uv thinks reachable (one recorded prune freed 140 KiB of a
   30 GB cache); the cache grew to 46 GB. Nothing counts it against a job's `disk_gib`, and no
   disk alarm warned.
3. Nothing retires a trial's venv (football-scans ticket "5090 shared folder: venv retirement and
   cache hygiene").

Cleanup done by hand 2026-12-15 (owner-approved): 79 -> 309 GB free, including 41 pulled runs via
`vibes-scheduler clean --older-than 7d` and `uv cache clean` (45.6 GiB).

## Done when

- [ ] The host settings set the uv link mode (hardlink on a host, so job scripts stop setting it;
      copy only where cache and venv sit on different filesystems).
- [ ] `vibes-scheduler clean` gains a `uv cache clean` step for idle hosts.
- [ ] `status` and job admission warn or refuse below a free-space floor (suggest ~150 GB on the
      5090).
- [ ] Shared caches (uv cache, shared venvs) count somewhere in disk planning (`disk_gib`).
- [ ] Versioned assets on a host keep current + previous per asset name; older versions are pruned
      (the official copy lives on Archive/HF). On the 5090, `~/gpu-jobs/assets` (100 GB, 48
      folders) held block-type-layer v28..v34 with crossfit/supplement variants, region-layer
      v19..v27, continuation-layer v17+v21, ad-mask-layer v3+v12.
- [ ] One HF cache per host, set in host settings (the 5090 had four: gpu-jobs/shared/hf 43 GB,
      football-scans/shared/hf 8.8 GB, shared/tecmo-hf, ~/.cache/huggingface 2.4 GB). Qwen4 files
      must survive any move (offline loads).
- [ ] The code-snapshot step prunes snapshots older than `previous` when it makes a new one (each
      tecmo snapshot ~6.3 GB, one per job-run commit).
- [ ] Everything on a host lives under `gpu-jobs/<repo>/` with an `asset.json`; `status` lists
      untagged top-level folders (strays found: ~/tecmo-job 19 GB, ~/stock-vibes 16 GB,
      gpu-jobs/zelda-characters 43 GB).
- [ ] `clean` reports unproven/unfinished runs older than N days so they are pulled or
      force-cleaned (25 were skipped on 2026-12-15).
- [ ] Per-repo soft disk budgets on a host, reported by `status`.

## Log

- 2026-12-15 main: filed from the 5090 disk incident; customers tecmo-super-bowl and football-scans.
