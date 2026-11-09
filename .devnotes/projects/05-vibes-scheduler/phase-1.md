# Phase 1 log: football-scans first (2026-11-08)

Owner, 2026-11-08: "This makes sense. I think we start on it. I have not reviewed the seven
decisions and we should proceed provisionally and check if things seem fishy or short-sighted."
The decisions' provisional status is in the [README](README.md). Ticket in football-scans:
`261108-repo-scheduler-phase-1`. This page lists the domains phase 1 found and how each was
named or fixed.

## Built

- **Asset registry and sync** (football-scans `tools/rented-gpu/assets.json`, `assets.py`).
  - Manifests are built from the archive copy and kept under `.archive/assets/<name>/<version>/`.
  - `push` seeds a `.partial` replica on the host with hard links from an existing copy, rsyncs
    the difference, then a Slurm CPU job checks every file and that nothing extra is there.
    Only then is it renamed, made read-only and marked `VERIFIED`.
  - The 2026-11-07 hand copies were adopted as `corpus/c0f0de5e08d1` (1,395 files, 9.14 GB) and
    `keyed-pages/ebda4a7d9fd8` (142 files, 6.53 GB). rsync moved 0 bytes and every hash
    matched. Each verify took 76 s.
- **Job-file rules** (`job_spec.py`, enforced by `gpu_host.py` before every submit).
  - The job either checkpoints or declares why not.
  - `assets` become `$ASSET_<NAME>`. A job is refused when a replica it names is not verified.
    A container gets the asset home mounted read-only.
  - `--resume` continues a checkpointed job over its finished parts.
  - The eight legacy jobs that write only at the end carry `end-only:` with the ticket that
    moves them to shards.
- **Store snapshots** (`block-store snapshot`, `block_store/snapshot.py`, `docs/snapshots.md`).
  - An online backup from a read-only connection: the live store is never written.
  - Rollback-journal copy, a sidecar, a manifest, and the `.partial` folder renamed only at
    the end.
  - Refused while the WAL is over 4 GiB.
- **WAL alarm** (`block_store.db.wal_alarm`, printed by `connect`).
- **Host cache table** (football-scans `tools/rented-gpu/README.md`): owner, size, rebuild
  source, cap and prune for each cache.
  - Removed six finished deberta smoke runs, 11 GB. Their weights are on the archive.
  - `uv cache prune` freed only 140 KiB, so its cap moved to 50 GB with `uv cache clean`.
  - The 217 GB crop cache is kept under a 250 GB cap: the next block-vector run reuses it.
  - tecmo's caches are listed, not touched.

## Domains found

| Kind | What | Where named or fixed |
| --- | --- | --- |
| hidden | The block store had no current backup (newest 2026-11-06) and no read-only copy jobs could use | snapshots: `block-store snapshot` |
| hidden | A hot store's WAL had no size policy; a 22.6 GB WAL took the internal disk under its floor (5.4 GiB free at 6:45 PM). Readers that hold one transaction for hours (a scratch script, about 2 h; `marker_queue.py loop`, connections open 6 h; a page-skip miner draw) pin checkpoints | WAL alarm; "no long transactions" in [job-contract.md](job-contract.md); decision 7 note |
| shadow | The corpus replica's real sync is the Marker and Paddle job files' `uploads` of `.archive/corpus` (a tar per job, skipped by a size-and-mtime marker), not a hand rsync | assets adopt it; those jobs move to `assets` next (football-scans ticket) |
| mixed | Corpus ownership: football-scans owns the corpus db and its use (2026-10-28), but the files live in tecmo's cache and football-scans `AGENTS.md` still says "owned by tecmo" | registry `owner` names both; manifests are kept on our side, never in tecmo's folder; decision 3 changed |
| mixed | `~/gpu-jobs` is both the host's job dir and tecmo's own root (`runs/`, `shared/`), while football-scans sits in a subfolder | `assets/` placed beside them as a host convention; recorded for the scheduler's host layout (2a) |
| hidden | Containers mounted only the repo's job root, so a shared asset home was invisible in the box | `gpu_host.driver` mounts the asset home read-only when a job names assets |
| hidden | page-skip and block-type-model read every `.archive/...` path relative to the cwd, with no override (only `BLOCK_STORE_DB` and `TECMO_ARCHIVE`). block-type's export opens the store with `block_store.db.connect`, which writes schema; it cannot read a snapshot | tickets to their leads (football-scans); `block_store.snapshot.open_snapshot` is the read-only open they can use |
| shadow | page-skip wrote its own read-only store open (`pages.connect`) because block-store had none | `snapshot.open_readonly` / `open_snapshot` now exist in block-store |
| false guard (none found) | The checkpoint rule could have become one if `end-only:` were silent; it warns on every run instead | `job_spec.end_only_warning` |
| drift | tecmo's `gpu_host.py` (392 lines, branch `chore/pr-ceremony`, mid-ceremony) has none of the asset, checkpoint or resume rules; 154 differing lines against ours | left alone on purpose; both copies retire in 2c |

## Open

- The store snapshot waits for the WAL checkpoint, then goes to the archive and the host as
  `block-store/2026-11-08`. After that, the `asset-smoke` job reads all three replicas in a
  container.
- page-skip and block-type real runs on the host need the fixes in their tickets: an archive root
  from env, a read-only store open, the embeddings product and weights as assets (weights through
  HF, step 1g).
- Marker and Paddle jobs move from `uploads` of the corpus to `assets`. Then `shared/corpus` and
  `shared/pages` retire. They share inodes with the replicas, so they cost no space meanwhile.

## Paused 2026-11-08 7:31 PM

On the owner's word via the coordinator (Claude quota). The store snapshot is done on the archive
(`blocks-2026-11-08`, 29.7 GB). Its push to the host was stopped at 196 MB and resumes with
`assets.py push block-store --version 2026-11-08`. Then comes the `asset-smoke` job. The full
state and resume order are in football-scans ticket `261108-repo-scheduler-phase-1`.
