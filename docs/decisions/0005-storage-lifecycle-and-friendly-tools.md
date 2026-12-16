# 0005: Storage lifecycle across five volumes and friendly, autofix-first tools

- Status: decided (heygrady, 2026-12-16)
- Date: 2026-12-16
- Ticket: 261216-standards-scheduler-local-pull-retention, 261215-standards-scheduler-host-disk-hygiene, 261216-standards-doctor-init-and-finishing-nudges

## Context

Disk space on both the local machine and remote GPU hosts kept refilling despite prose policies in
`vibes-store` and `disk-upkeep`. Four patterns recurred across repos:

1. **Duplicating huge datasets and weights** (training jobs pulling every epoch twice; downstream
   products copying GBs of upstream rows instead of referencing them by key; rewriting big files
   in place inside Time Machine scope).
2. **Massive sets of loose small files** (thousands of `.json`/`.txt` round logs and `.png`/`.jpg`
   image crops, even for short-lived research data).
3. **Splashy publishes and unbounded rollbacks/replicas** (unlimited dated rollback snapshots and
   100+ GB of older asset replicas on GPU scratch hosts).
4. **Drifting and staleness** (new dataset/model releases leaving old consumers and old scratch
   alive).

Owner (2026-12-16):
- "Managing our disk resources is as important as our compute resources. Both of which should be
  utilized efficiently as a matter of course."
- "Prose policy works when the tooling guides you to it... autofix it by default and then surface
  only the errors that don't have an autofix available... linting is the right place to get picky
  about that 5% finishing work... Generally this is when we first launch a job or run a script or
  initialize a datasource. There is an enormous sunk cost bias at play."

## Decision

1. **One uniform storage contract across five volumes** (no home-hardware specifics in shared
   standards; every volume organizes by `projects/<repo>/` and carries `asset.json`, leases, and
   budgets):
   - `local volume` (`~/projects/<repo>/.local/<asset>`): hot working state only.
   - `archive volume` (`~/projects/<repo>/.archive/<asset>`): local/USB cold archive.
   - `tailscale-volume` (`tailscale-volume/projects/<repo>/<asset>`): read/write network-shared
     archive over Tailscale (SMB/SFTP), visible to both local and `tailscale-gpu` hosts.
   - `tailscale-gpu-volume` (`tailscale-gpu-volume/projects/<repo>/<asset>`): `tailscale-gpu`
     (SSH+GPU worker) local NVMe scratch, caches, and active runs.
   - `google-drive` (`google-drive/projects/<repo>/<asset>`): portable shared workspace reachable
     from every runner (Colab natively, `tailscale-gpu`/RunPod/Vast.ai via `rclone`).
2. **Scalable formats by default, even for short-lived research:** Parquet (zstd) or SQLite (WAL)
   for tabular and per-round research outputs; WebDataset (`.tar` shards, 100–500 MB) + Parquet
   index (or Parquet binary column for thumbnails) for image corpora.
3. **Reference, don't duplicate; bound rollbacks; upgrade by default:** downstream products store
   keys/ids + manifests; rollbacks keep 1 level per partition/year and replicas keep
   `current + previous`; publishing a new version includes a **Release Cascade** upgrading live
   consumers and retiring superseded local/host scratch.
4. **Friendly, autofix-first tooling with zero false alarms:** autofix what can be autofixed
   (`yarn fmt`, Time Machine backup scope, `asset.json` scaffolding); reserve doctors/linters
   (`vibes-scheduler doctor`, `repo-doctor storage`, `vibes-flow` finish nudges) for high-signal
   5% finishing checks and initialization-time nudges with clear fix instructions.

## Consequences

- **Easier:** expired local scratch is surfaced and removed by `repo-doctor storage --expire`
  instead of manual hunts; GPU hosts stay bounded via host-owned env defaults, `min_free_gib`
  floors, `assets prune`, and idle `uv cache clean`; jobs become portable across Colab,
  `tailscale-gpu`, and cloud GPU runners via `google-drive` and `tailscale-volume`.
- **Harder:** existing high-churn loose-file stores need incremental migration onto Parquet /
  WebDataset as they are next touched; `google-drive` and `tailscale-volume` transports need
  implementation in `vibes-scheduler`.
- **Revisit if:** a new volume class appears or an automated expiry rule ever flags a false
  positive (fix or tighten the check immediately rather than silencing it).
