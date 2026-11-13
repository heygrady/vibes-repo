---
title: "Cap the Time Machine Backup volume so it cannot crowd out the Archive volume"
status: parked
track: standards
created: 2026-11-11
updated: 2026-11-11
---

Parked by the owner on 2026-11-11: "park a ticket for this with enough detail that someone who was
totally cold on what this is could understand it." Nothing has been changed on the drive.

## The setup, for someone new to it

The owner's Mac has one external 4 TB USB drive. macOS formats it as a single **APFS container**
(the physical space), and the container holds two **volumes** (like partitions, except they share
the container's free space instead of having fixed sizes):

| Volume | Mounted at | What it holds | Size on 2026-11-11 |
| --- | --- | --- | --- |
| `Archive` | `/Volumes/Archive` | repos' cold data: `.archive` symlinks of football-scans and tecmo-super-bowl point here, plus agent history and other projects | 548 GB |
| `Backup` | (Time Machine's own) | macOS Time Machine backups of the internal disk | about 3.0 TB |

Finder showed the drive as "3.6 TB / 4.0 TB (91.0%)". The container had about 360 GB free.

## How Time Machine uses space (the part that is not obvious)

- Time Machine keeps **hourly backups for 24 hours, daily backups for a month, and weekly
  backups for as long as there is room.** There is no setting for "keep N versions" and no
  retention per folder. You can change only *what* is backed up (exclusions), *how often*
  (System Settings, Time Machine, Options, Backup Frequency: hourly, daily, weekly or manual),
  and *how big* the backup may get (a quota).
- It **never deletes old backups to save space early.** It fills the space it can use and
  deletes the oldest backups only when the next backup needs room. So "3 TB used" means "it has
  had room", not "it needs 3 TB".
- It copies a **changed file whole**. A 20 GB database touched every day is a new 20 GB copy in
  each daily backup (up to about 600 GB a month), then about 80 GB a month in weeklies for as
  long as they are kept.

## The risk

Both volumes draw on the same free space. Time Machine thins its backups when **its own** next
backup needs room, not when the Archive volume needs room. So, as far as we know, a large write to
`/Volumes/Archive` (a model checkpoint, a layer package, a store snapshot) can fail with "disk
full" while Time Machine still holds months of old weekly backups. Nobody has hit this yet; the
container was 91% full when it was noticed.

## What has already been done (so the growth is slower)

- Rebuildable folders are excluded from Time Machine (`node_modules`, `.venv`, `.local/cache`,
  `.local/layers`, `~/.cache/huggingface`, `~/.cache/uv`), and `repo-doctor storage` /
  `vibes-hooks install` keep them excluded
  ([261111-standards-archive-drive-policy](../open/261111-standards-archive-drive-policy.md)).
- football-scans' block store shrank from 34 GB to 11 GB on 2026-11-11 (it stays backed up by the
  owner's choice), and shrinks to about 2-3 GB after its next retire.

## The fix (owner's call, not run)

Give the Backup volume a **quota** (a hard upper limit): Time Machine then prunes its oldest
backups inside that limit, and the rest of the container stays free for Archive. Either:

- **Terminal:** `tmutil destinationinfo` lists the backup destination and its `ID`; then
  `sudo tmutil setquota <ID> <size-in-GB>` (needs an admin password; macOS 11 or later). Check
  with `tmutil destinationinfo` again.
- **Disk Utility:** select the Backup volume, Edit (or the "i" info), set a **quota**; or select
  the Archive volume and set a **reserve** (space guaranteed to it).

Size: a quota of about **3.0 TB** keeps today's backups (no immediate pruning) and leaves about
1 TB for Archive (548 GB used). A smaller quota (say 2.5 TB) prunes the oldest weeklies at the next
backup. Both are reversible (set a larger quota, or remove it).

## Done when

- [ ] The owner picks a size (or decides a reserve on Archive instead) and sets it.
- [ ] `tmutil destinationinfo` (or Disk Utility) shows the quota; a line in the disk-upkeep
  skill's asset-record reference records the setting and why.
