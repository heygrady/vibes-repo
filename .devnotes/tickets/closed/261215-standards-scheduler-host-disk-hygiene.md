---
title: "scheduler: host disk hygiene"
status: closed
track: standards
from: owner
labels: [scheduler, disk, gpu]
created: 2026-12-15
updated: 2026-12-26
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

- [x] The host settings set the uv link mode (hardlink on a host, so job scripts stop setting it;
      copy only where cache and venv sit on different filesystems).
- [x] `vibes-scheduler clean` gains a `uv cache clean` step for idle hosts (`--uv-cache`).
- [x] `status` and job admission warn or refuse below a free-space floor (`min_free_gib`, suggest ~150 GB on the
      5090).
- [ ] Shared caches (uv cache, shared venvs) count somewhere in disk planning (`disk_gib`).
- [x] `clean --older-than` applies the age rule itself (football-scans owner rule: host runs past
  7 days are junk even without pull proof). 2026-12-18: the dry run on the 5090 removed 4 runs and
  skipped 72 as unproven (26 GB); the lead deleted them by hand. Unproven old runs should go by
  default, logged, with `--keep-unproven` for the rare case; unfinished runs past the age go too
  unless a live process holds them.
- [x] `clean --older-than` runs after every job finishes (autofix, not a report), per ADR 0005.
- [x] `clean` never deletes a run that something links into: before deleting it, look for symlinks
  under the host root pointing into the run (`find <root> -type l -lname '<run>/*'`) and keep and
  report it ("a product lives in this run: move it to its record or an asset, then repoint"); after
  a pass, report new broken links (`find <root> -xtype l`). 2026-12-18: an old run deleted by hand
  without pull proof held a live documents release that tecmo's stage path linked into; the job
  failed at once.
- [x] Versioned assets on a host keep current + previous per asset name; older versions are pruned
      (`vibes-scheduler assets prune --keep 2 [--dry-run]`). On the 5090, `~/gpu-jobs/assets` (100 GB, 48
      folders) held block-type-layer v28..v34 with crossfit/supplement variants, region-layer
      v19..v27, continuation-layer v17+v21, ad-mask-layer v3+v12.
- [x] One HF cache per host, set in host settings (`hf_home` + `uv_cache_dir` injected into `job.env`). Qwen4 files
      must survive any move (offline loads).
- [x] The code-snapshot step prunes snapshots older than `previous` when it makes a new one (each
      tecmo snapshot ~6.3 GB, one per job-run commit; tecmo's `stage_code_snapshot_run.sh` narrowed
      its Slurm guard to `stage-path`/`ratings-path` jobs on 2026-12-16).
- [x] Everything on a host lives under `gpu-jobs/<repo>/` with an `asset.json`; `status` lists
      untagged top-level folders (strays found: ~/tecmo-job 19 GB, ~/stock-vibes 16 GB,
      gpu-jobs/zelda-characters 43 GB).
- [x] `clean` reports unproven/unfinished runs older than N days so they are pulled or
      force-cleaned (25 were skipped on 2026-12-15).
- [x] Per-repo soft disk budgets on a host, reported by `status` (`soft_budget_gib`).

## Log

- 2026-12-15 main: filed from the 5090 disk incident; customers tecmo-super-bowl and football-scans.
- 2026-12-16 (`feat/scheduler-disk-hygiene`): implemented host-owned `uv_link_mode`/`hf_home`/`uv_cache_dir`, `min_free_gib` floor in `probe` & `status`, `soft_budget_gib` + untagged top-level folder warnings in `status`, `vibes-scheduler assets prune --keep 2 [--dry-run]`, `vibes-scheduler clean --uv-cache` (idle-only), and explicit action line for unproven/unfinished runs; 152/152 scheduler tests pass (`test_host_disk_hygiene.py`). Remaining: accounting for shared caches/venvs in `plan.disk_gib`, plus configuring `min_free_gib`/`hf_home` in customers' `hosts.json`.
- 2026-12-18: implemented the age rule (`--keep-unproven` for the old one; unfinished runs go unless Slurm/PID holds them), the linked-into guard with a broken-link warning, and the after-job pass (host `retention`, default 7d) in `retention.py`; focused tests in `test_retention.py`.
- 2026-12-18: domain review (football-scans): **safe delete** is its own feature. Agents still delete host folders by hand (`find`/`rm` and a cleanup .txt), the way the documents release was broken. Add `vibes-scheduler host rm <path>...`: refuses with inbound links, can require proof the folder is a replica (`--replica-of <local path>`: rsync --ignore-existing finds nothing missing), writes a dated log on the host, reports new broken links after. AGENTS.md and the disk-upkeep skill tell agents to use it.
- 2026-12-18 (`feat/remote-storage-doctor`): built **safe delete**: `vibes-scheduler host rm --host H PATH... [--replica-of LOCAL] [--why] [--dry-run]` (`safe_delete.py`): refuses paths outside the host root/assets home, inbound links (one `find -type l` listing, relative targets resolved, a step past retention's absolute-only `-lname`), and with `--replica-of` any file rsync `--ignore-existing` lists; appends a dated line to `<root>/cleanup-<date>.txt`; warns on new broken links. The same core serves `storage --fix`. disk-upkeep skill line added; repo AGENTS.md files not edited (each repo's own pass). Tests: `test_safe_delete.py`, `selftest/shell_storage.py`.
- 2026-12-26: closed, completed. Every box but one ticked and released; the open one (shared caches in `disk_gib`) moved to 261218-scheduler-env-cache.
