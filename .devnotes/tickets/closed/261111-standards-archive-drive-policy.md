---
title: "Archive drive policy: every top-level folder owned, and backup scope from designations"
status: closed
track: standards
created: 2026-11-11
updated: 2026-12-26
---

From football-scans' archive survey (2026-11-11; football-scans
`.devnotes/tickets/open/261111-archive-drive-survey.md`). Owner: "We just want to get this under
control so the next survey immediately finds this and recommends what can be deleted or brought on
policy ... keep useful stuff in cold storage and be sure it's not useless temp cruft or some
unbounded growth pile."

Two policy gaps in `disk-upkeep` / `archive-upkeep`, both machine-wide like the 15 GiB floor.

## 1. Unowned top-level folders on the archive drive

`/Volumes/Archive` (548 GB) has top-level folders no repo declares: `claude-archive`,
`codex-archive` (19 GB, agent sessions by month), `projects` (17 GB: ComfyUI models,
stock-data-loader, Babylon.js), `project-archive/stock-vibes`, and an old pre-`_fun/` copy
`project-archive/tecmo-super-bowl` (53 GB, nothing since Sept 28). A repo's `.archive/AGENTS.md`
covers only its own folder, so a survey has nowhere to look these up.

- [x] (2026-12-04) A drive-level `AGENTS.md` (at `/Volumes/Archive/`) listing each top-level folder: owner
  (a repo, an app, or the owner), designation, retention, and the ticket for anything unassessed.
- [x] (2026-12-04) `archive-upkeep` says a survey starts there and reports any folder missing from it.
- [x] (2026-12-04) Agent history (codex-archive, claude-archive): owner: "We don't need these on the archive drive. They can expire. Not a huge deal though." Recorded as expiring in the drive's `AGENTS.md` (lease until 2026-12-11); nothing deleted.

## 2. Backup scope: Time Machine follows the designation

The same 4 TB container holds Time Machine's Backup volume, about 3.0 TB. Nothing in the repos is
excluded (`tmutil isexcluded`: `.local/`, `.local/store`, `.venv`, `node_modules` and
`~/.cache/huggingface` are all included). Time Machine copies a changed file whole, so a 20 GB
SQLite store written every hour is copied again every hour (thinned to daily after a day, weekly
after a month), and every rebuildable cache and checkout is backed up as if it were unique.

Proposed rule: the backup follows the asset record.

| Designation / record | Time Machine |
| --- | --- |
| `cache` (has a rebuild), `.venv`, `node_modules`, package and model caches | excluded |
| `checkout` (record `archive:` / `hf:`: the official copy is elsewhere) | excluded |
| `scratch` | excluded (it expires) |
| `keep` with record `this` (sole copy) | backed up |
| a working database with its own snapshot ceremony (e.g. football-scans' block store) | excluded, if its snapshots and packages are the backup; otherwise backed up. The owner decides per store |

- [x] (2026-11-11) The rule in `disk-upkeep` (asset-record reference), with `tmutil addexclusion <path>` (sticky,
  no sudo, reversible with `removeexclusion`) for folders; files that are replaced by rename lose a
  sticky exclusion, so exclude the folder that holds them.
- [x] (2026-11-11) Built as `repo-doctor storage` warning `storage-backup-scope` plus
  `--apply-backup-scope`; the owner asked for it applied by default, so `vibes-hooks install` applies it
  too (rule: `packages/repo-doctor/src/storage/backup-scope.ts`). The store stays backed up (owner).
- [ ] `layer-store` (vibes-model): the backup section names this; immutable packages are written
  once, so they cost the backup once.

Related, parked: the Backup volume quota, [261111-standards-time-machine-backup-quota](../parked/261111-standards-time-machine-backup-quota.md) (owner's call, written for a cold reader).
- 2026-12-04: triage 2, size M, still real. The drive is mounted (`/Volumes/Archive`: `claude-archive`, `codex-archive`, `project-archive`, `projects`) and has no `AGENTS.md`; `archive-upkeep` does not say a survey starts there; the `layer-store` backup note lives in vibes-model, not checked. Next step: write `/Volumes/Archive/AGENTS.md` (owner, designation, retention per folder, with the owner's say on `codex-archive` and `claude-archive` retention), then the one line in `archive-upkeep`. Part 2 (backup scope) is done.
- 2026-12-04: parts of section 1 done: `/Volumes/Archive/AGENTS.md` written (every top-level folder with owner, designation, retention; codex-archive and claude-archive expiring, lease until 2026-12-11, owner said they can expire); `archive-upkeep` says a survey starts there. Left open: the `layer-store` backup note in vibes-model (another repo: `skills/layer-store` mentions backups only as snapshots, nothing on Time Machine scope). Also open on the drive: `projects` (17 GB) is unassessed (owner to assess) and the old `project-archive/tecmo-super-bowl` is now an empty stub, a delete candidate.

## Log

- 2026-12-26: closed, superseded: ADR 0006 retires the USB archive drive; the work is in 261225-standards-drive-home-budgets-portable-jobs.
