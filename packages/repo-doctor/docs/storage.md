# The storage doctor (`src/storage/`, `repo-doctor storage`)

Read-only check of a repo's `.local/` and `.archive/` against the asset records and the tracked
table (`disk-upkeep`, `local-upkeep` and `archive-upkeep` skills). It reports and never deletes,
moves or writes. Exit 0 means every asset is on policy ("the storage doctor is green"), 1 means
findings, `--json` prints `{ findings, counts, soleCopies, skipped }`. `--doc` names the table
(default `docs/storage.md`). Folders no repo owns (agent-CLI history, temp files) are the machine
check's: [machine.md](machine.md).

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

## Folders that hold other assets

A folder whose direct children carry their own `asset.json` (`.local/work/gpu-host`, where every job's
results land) is a container, whatever its own record or row says: the check looks inside it, each
child expires by its own lease, and the container itself is never expired. A folder with a live record
deeper inside is kept too.

## Expiring to Drive (`src/storage/expire.ts`, `save.ts`)

`storage --expire` lists what policy lets go; `--apply` deletes it. With `--save-to <rclone path>`,
`--apply` deletes a folder only after its copy on Drive is proven, one folder at a time:

1. Pack it as `<name>.tar.zst` and compare the archive with the folder, every file by sha256.
2. Upload it with `<name>.mtree` (the file list) to `<save-to>/<today>/<where it was under .local>/`,
   never replacing a different file, and compare checksums there.
3. List the folder again. If it changed meanwhile, it stays.

It looks under `.local` only (the archive drive is slow to walk and is not what fills up), and still
keeps what the archive's model registries reference.

Any failure keeps the folder, says `kept, not saved`, and exits 1. Because it is saved, a folder
with weights goes too. A folder written in the last two days stays (a folder with no record
inherits a shared date, and may be in use), and so does one with a file open, or all of them when
open files cannot be listed. Needs macOS's `tar` (bsdtar), `lsof` and rclone; a folder that
hard-links one file twice inside itself does not match its archive and stays. Restore with
`tar --zstd -xf <name>.tar.zst -C .local/<where it was>`.

### A folder that code names

A tracked `.py`, `.ts`, `.sh` or `.json` file that names the folder is its **reader** (tests,
`docs/`, `.devnotes/` and lock files are not). A plain word inside a work folder (`<run>/root`,
`<run>/joined`) counts only in a file that names `<run>` too. Its lease still ends:

- **The repo has a fetch cache** (`storage/homes.json` `cache`, and `.venv`; vibes-store
  `docs/cache.md`): the folder is filed at its own path with `vibes_store.cache file`, then
  removed. The reader brings it back with `vibes_store.cache fetch <path>`.
- **It has none:** the folder stays, reported over its lease with its size and the reader.

The cache folder itself is never expired: `evict` keeps its budget. When `.archive` links into it,
the check skips `.archive`.

### A folder with a game ROM

ROMs never go to Drive (`src/storage/look.ts`, the same file types as vibes-store's `ROMS`). With
`--save-roms-to <rclone path>` such a folder goes there instead, saved and checked the same way: a NAS
the machine reaches over SSH. Without it, it stays, and so does one that code names, since `fetch`
brings back only what is on Drive. For a Synology the path is

```text
:sftp,ssh=ssh <host>,shell_type=unix,known_hosts_file=none,path_override=@/volume1:/homes/<user>/projects/<repo>/expired
```

`path_override` is what lets rclone read checksums there; the clean-up refuses a copy whose checksums it
cannot compare. `ssh` itself checks the host's key.

## A project over its size (`src/storage/project-budget.ts`)

A lease does not keep a disk free: a busy project writes more in a week than a week's leases let go.
So the tracked doc may give the whole project folder a size, in a table of its own:

```text
| Path | Over budget |
| --- | --- |
| `.` | 10 GiB |
| `.local/work/*` | leaves |
| `.local/work/ledger` | stays |
| `.local/work/run-7` | stays until 2026-12-31 |
```

With `--expire --save-to`, after the expired folders, a project still over that size lets go of the
folders in its `leaves` rows, the longest unused first, until it fits. The save, the checks and the
own-path filing are those above. The differences:

- **A folder used in the last day stays**, however far over it is. Use is a write, or the first read
  after one: macOS notes no later read (tried 2026-12-26), so a folder that is only read, day after day,
  looks unused. Hold one like that with a `stays until` row. A file open at that moment holds it too.
- **A lease does not hold a folder** here; a `stays` row does. So does a record or a row that says
  `keep`, `archive` or `checkout`, on the folder or on one inside it.
- Folders under 16 MiB are passed over. In a container, each folder with its own record is a unit.
- The last lines say the project's size against its budget. Still over is not a failure: what is left
  is in use, or not in the table.

Only what a `leaves` row names can go, so list no folder that code expects to find by itself. Every
folder saved, by a lease or by this, is a line in `.local/saved-to-drive.tsv`: day, path, bytes, where.
A repo without the table is never trimmed; a table that cannot be read trims nothing and exits 1.

### What a commit says about it (`src/storage/size-note.ts`)

After `storage --expire --apply`, a project with a budget has its size and its `.local/` folders (two deep)
written to `.local/size.json`, with the last measurement of an earlier day beside it. The commit hook
(git-hooks `src/disk.ts`) reads that file and says one line, once a day, while the project is over: how big
it was, on which day, and what grew. A measurement over three days old says nothing. The other line is the
machine's free space, read at that moment, when it is under 15 GiB. Neither blocks, and CI is quiet.

## Git worktrees (`src/storage/worktrees.ts`)

`storage` lists every linked worktree (`git worktree list`): size, last commit, commits on no
other branch, and what `--expire` would do. `--expire --apply` does it. Idle means no lock, no
process with a file open in it, and nothing written for two days.

| Worktree | What happens |
| --- | --- |
| idle and clean | `git worktree remove`, never `--force`; the branch stays |
| idle with uncommitted or untracked files, ignored files nothing rebuilds, or a detached commit | stays; its ignored `.venv`, `node_modules` and own uv cache go |
| locked, in use or written lately | untouched |

A repo whose uv `cache-dir` is relative fills a new cache in every worktree. `UV_CACHE_DIR` set to
the main tree's cache, as an absolute path, overrides it and shares one.

## Findings

| Rule | When |
| --- | --- |
| `storage-undesignated` | no record, no row |
| `storage-bad-record` | an unreadable model registry, unreadable `asset.json`, unknown designation, bad record or date, a cache with no rebuild, a bad budget or invalid `Max lease` |
| `storage-unverified` | a `checkout` or `archive` whose record is missing, `this`, or has no `verified` date |
| `storage-no-lease` | scratch with no `until`, or a checkout lease missing its end condition, who, or why |
| `storage-lease-expired` | `until` is past, or the `closes` ticket is in `.devnotes/tickets/closed/`; the message says whether policy lets it be deleted |
| `storage-lease-too-long` | active scratch dated farther ahead than its applicable limit |

Five more are **warnings** (exit stays 0): `storage-over-budget`, a budgeted path that measures over its
budget (`du -sk`): the size of a folder on this machine is no fault of the commit being checked;
`storage-backup-scope`, see below; `storage-second-uv-cache`, a uv cache inside the project
(`src/storage/uv-cache.ts`), with the file whose setting makes it: an environment shares files only with the
cache it was built from, so with a private one it is downloaded and stored again, whole;
`storage-private-yarn-cache`, the same for `.yarn/cache` when `.yarnrc.yml` says
`enableGlobalCache: false` and git does not hold the folder (`src/storage/yarn-cache.ts`); and
`storage-small-files`: an asset with over 500 files under 1 MiB, of any type, in `.local/` or
`.archive/` (`src/storage/small-files.ts`). The message names the form to pack into (vibes-store
skill, "Never a file per item"). A tree gets one line, for its outermost folder. It stops at the 501st file, skips repo checkouts and environments,
and gives the archive 20 seconds in all, since that may be a slow drive or a share; what it did not
get to is said in one line.

## Backup scope (`src/storage/backup-scope.ts`)

`backupScope` is the one rule for what stays out of Time Machine:

- what tools make again (`rebuiltFolders`), at the root and in each workspace: `node_modules`,
  `.venv`, any folder with a `CACHEDIR.TAG` (cargo, uv, pytest and ruff mark theirs), a
  `.yarn/cache`, and the fetch cache `storage/homes.json` declares;
- every `.local/` asset designated `cache`, `checkout` or `scratch` (table rows included), or marked
  `backup: no`, at the coarsest folder whose every asset qualifies.

`keep`, `archive`, `sync` and anything undesignated stay backed up and keep their folder out of the
coarse exclusion. **`backup: no`** is for a `keep` that must not leave the machine, such as a signed-in
browser profile: a `Backup` column in the table with `no`, or `"backup": false` in `asset.json`.

An exclusion is a mark on the folder, so a folder made anew has none. Nobody has to remember that:

| When | What runs |
| --- | --- |
| every commit | the post-commit hook, for what tools make again (`excludeRebuilt`, 0.1 s) |
| every night | `repo-doctor machine --backup-scope --apply`: the shared caches in the home folder and every project under the same top folder, set up or not (`src/machine/backup.ts`) |
| `vibes-hooks install`, `storage --apply-backup-scope` | one repo's whole scope |

`repo-doctor storage` warns `storage-backup-scope` for a path that is still backed up. The
`BackupRunner` is injected (tests never call tmutil); without tmutil (Linux, CI) there are no findings
and `--verbose` says so. tmutil takes a second for each path it marks, so 16 run side by side.

**An exclusion keeps a folder out of the backup, not out of local snapshots**: a snapshot is always
the whole volume, so what was deleted stays on the disk until the snapshot goes, up to a day.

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
