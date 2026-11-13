# The storage doctor (`src/storage/`, `repo-doctor storage`)

Read-only check of a repo's `.local/` and `.archive/` against the asset records and the tracked
table (`disk-upkeep`, `local-upkeep` and `archive-upkeep` skills). It reports and never deletes,
moves or writes. Exit 0 means every asset is on policy ("the storage doctor is green"), 1 means
findings, `--json` prints `{ findings, counts, soleCopies, skipped }`. `--doc` names the table
(default `docs/storage.md`).

## What counts as an asset

Walking from each root (`.local`, `.archive`), a path is an asset when it has, in order: an exact
row in the table, an `asset.json` in the folder (never through a symlink), or a parent `<dir>/*`
row whose designation is not `family`. A folder with a `<dir>/*` row, or with rows below it, is
descended into instead. Anything else is `storage-undesignated`, including a loose file at the
root. `AGENTS.md`, `CLAUDE.md`, `asset.json` and `.DS_Store` are not assets.

## Findings

| Rule | When |
| --- | --- |
| `storage-undesignated` | no record, no row |
| `storage-bad-record` | unreadable `asset.json`, unknown designation, bad record or date, a cache with no rebuild, a bad budget |
| `storage-unverified` | a `checkout` or `archive` whose record is missing, `this`, or has no `verified` date |
| `storage-no-lease` | a `checkout` or `scratch` with no `until` or `closes`, or a checkout lease with no who and why |
| `storage-lease-expired` | `until` is past, or the `closes` ticket is in `.devnotes/tickets/closed/`; the message says whether policy lets it be deleted |
| `storage-over-budget` | a budgeted path measures over its budget (`du -sk`) |

One more is a **warning** (exit stays 0): `storage-backup-scope`, see below.

## Backup scope (`src/storage/backup-scope.ts`)

`backupScope` is the one rule for what stays out of Time Machine: `node_modules` and `.venv` at the
root and in each workspace, and every `.local/` asset designated `cache`, `checkout` or `scratch`
(table rows included), at the coarsest folder whose every asset qualifies. `keep`, `archive`,
`sync` and anything undesignated stay backed up and keep their folder out of the coarse exclusion.
`repo-doctor storage` warns `storage-backup-scope` for each path that is `[Included]`;
`--apply-backup-scope` runs `tmutil addexclusion` on them; `vibes-hooks install` runs the same
`applyBackupScope`. The `BackupRunner` is injected (tests never call tmutil); without tmutil
(Linux, CI) there are no findings and `--verbose` says so.

## Design goals (the tests check these)

- **Fast.** Only paths with a budget are measured; everything else is a directory listing and a
  stat. The size function is injectable, so tests never run `du`.
- **An unmounted archive is skipped, not a failure.** The report says it was skipped.
- **A symlink is an asset only through the table**: its target belongs to someone else, so no
  `asset.json` is read through it.
- **Sole copies are counted, not flagged**: a `keep` whose record is `this` is on policy, but is
  never deleted by it.
- **The backup scope is a pure function** of the assets and what exists, tested on a tiny tree
  with a fake runner; applying it twice excludes nothing the second time.
- **Temp dirs only.** The tests build a repo in a temp folder and never touch real data.
