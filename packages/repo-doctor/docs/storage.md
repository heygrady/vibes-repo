# The storage doctor (`src/storage/`, `repo-doctor storage`)

Read-only check of a repo's `.local/` and `.archive/` against the asset records and the tracked
table (`disk-upkeep`, `local-upkeep` and `archive-upkeep` skills). It reports and never deletes,
moves or writes. Exit 0 means every asset is on policy ("the storage doctor is green"), 1 means
findings, `--json` prints `{ findings, counts, soleCopies, skipped }`. `--doc` names the table
(default `docs/storage.md`).

## What counts as an asset

An exact asset row takes precedence over an `asset.json`. A non-family `<dir>/*` row supplies a
record for each otherwise unrecorded child. An exact or `<dir>/*` family row declares a container
whose children need their own records, even when the container has an asset record. Paths
leading to more specific table rows also count as declared containers.

Within a family the doctor walks directories to check deeper records and report unrecorded
folders. A recorded asset covers its own payload directories. Declare a subfamily when the
children are independent assets that each require a record. Outside families, the doctor follows
the tracked table. It never reads an `asset.json` through a symlink. It ignores `AGENTS.md`,
`CLAUDE.md`, `asset.json` and `.DS_Store` as standalone assets.

## Lease limits

Scratch requires a calendar deadline, even when a ticket can end the lease sooner. The doctor
flags deadlines more than seven calendar days from today by default. Add a `Max lease` column
to set a family's limit in whole days, such as `5` or `5 days`. The closest configured family
sets the limit for its descendants. A blank cell inherits the enclosing limit. A lease with
today's date is valid through today. Checkout and cache leases have no scratch limit.

## Budgets

A family budget caps the whole directory. An asset's own `budget` in its record or table row
is checked independently, including for nested assets in a family.

## Folders a model registry references (`src/storage/references.ts`)

A folder that `.archive/models/<model>/registry.json`, a `registry.lock.json` there or one under
`packages/` points at is never deleted, whatever its lease or `--include-weights`: the folder itself,
anything in it, or a folder above it. Every string in the registry counts (version entries and the
rest, prose included), relative to the repo, the registry's folder or `.archive/`, and through the
`.local` and `.archive` links. A lease-expired one reads `referenced by <model> <version>`. While a
registry does not parse (`storage-bad-record`), or the archive is not mounted, nothing is expired. A
model folder with no registry references nothing and holds nothing back.

## Findings

| Rule | When |
| --- | --- |
| `storage-undesignated` | no record, no row |
| `storage-bad-record` | an unreadable model registry, unreadable `asset.json`, unknown designation, bad record or date, a cache with no rebuild, a bad budget or invalid `Max lease` |
| `storage-unverified` | a `checkout` or `archive` whose record is missing, `this`, or has no `verified` date |
| `storage-no-lease` | scratch with no `until`, or a checkout lease missing its end condition, who, or why |
| `storage-lease-expired` | `until` is past, or the `closes` ticket is in `.devnotes/tickets/closed/`; the message says whether policy lets it be deleted |
| `storage-lease-too-long` | active scratch dated farther ahead than its applicable limit |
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
