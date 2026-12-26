# Keeping disks bounded: retention, the storage doctor, places, safe delete

The policy is vibes-repo ADR 0006: Drive is the home, every other disk is a cache with a budget.
The budgets themselves are in [disk-budget.md](disk-budget.md).

## Retention (`clean --older-than`)

What the retention tests check (`tests/test_retention.py`). `clean --older-than AGE` and the pass
after every job apply the same rules to the run folders under `<root>/runs`:

| Run | Goes | Host setting (default) |
| --- | --- | --- |
| smoke or burn-in | one day after it ended (unfinished: untouched that long), or once the full run of the same job has finished green after it | `trial_retention` (`1d`) |
| full run that ended green | three days after its Drive receipt (`drive/RECEIPT.json`). A pull to the Mac is not a filing | `filed_retention` (`3d`) |
| any other | past the age asked for (after a job: `retention`, `7d`) | `retention` (`7d`) |

- A run is a trial by its `MODE` file; with none, by a name ending `-smoke` or `-burnin`. An age
  shorter than a host setting wins over it.
- **No copy on Drive.** A full run with no receipt that is past the age is first only listed, "no
  copy on Drive", with how to file it; a pass at least 24 h later removes it. The time of the
  listing is `<run>/NO_DRIVE_COPY`; a dry run writes none.
- [Held runs](#holds) stay.
- Nothing goes that is queued or running (Slurm's `SLURM_JOB`, or a live PID); an unreadable queue
  deletes nothing.
- A run something under the host root (`host_root` when set) links into is refused: "a product
  lives here" ([link guard](#safe-delete-host-rm)).
- A run holding an `asset.json` that says `"designation": "keep"` or `"record": "this"` stays:
  file it on Drive first.
- `--keep-unproven` turns the two early rules off and keeps the older proof rule: only finished runs
  proven pulled go (the PULLED marker, or every output folder under `OUTPUTS` marked or covered by
  the local record; `outputs_elsewhere` runs hold nothing to lose), unfinished ones stay.
- Deletions go through the [safe delete](#safe-delete-host-rm): a dated line with its reason in the
  host's `cleanup-<date>.txt`. `--dry-run` says first what would really be freed, then lists each
  run with its own `du` size, which counts files it shares (a venv hard-linked from the uv cache
  frees nothing).
- After a pass, broken links under the host root are a warning list (uv cache git checkouts
  excluded).
- Then the host's Drive input cache (`<root>/drive-cache`): an input no run has used for 7 days
  goes (`drive_host.CACHE_DAYS`), and so does a download nobody finished; one a run still links to
  stays. A Drive job does this itself when it starts.
- On a `local` host where no job has run yet, `clean` says so and exits 0. `disk-upkeep`'s
  `daily-expire.sh` runs it for every `local` host.
- After a job, at most once an hour per host, the same pass runs for the repo on that host, then the environments, the Drive
  cache, the [budgets](disk-budget.md#host-budgets) and the storage report; a failure is said, never
  raised. A Colab VM is thrown away with its session: nothing is cleaned there.

## Holds

`vibes-scheduler host hold RUN... --until DATE --why TEXT [--host H]` keeps run folders from every
deletion: `clean` (also of one job), the after-job pass, the budget pass, `storage --fix`, `host rm`
(unless `--force`) and the removal of a trial's weights before a pull (tests `test_holds.py`).
`--release` ends one. `DATE` is today or at most 14 days ahead; hold again to go on. `places` and
`storage` list the holds in force.

- A run name writes `<run>/HOLD` (the run must exist).
- A pattern with `*` or `?` also covers runs not made yet (`'train-v28*'`; quote it). It is a line
  in `HOLDS` in the repo's folder on the host, so it covers that repo's runs. It needs at least 3
  other characters.
- Holds that cannot be read delete nothing.
- Only a vibes-scheduler that has this command obeys a hold: every repo that cleans the host
  needs it.

## Storage doctor (`storage`)

`vibes-scheduler storage [--host H | --gdrive [SPEC]] [--fix] [--dry-run] [--force] [--json]` is the Mac
doctor's check (`repo-doctor storage`, ADR 0005) for the repo's folder on a host or on Drive
(tests `test_storage.py`, `test_drive_check.py`). It prints the 25 biggest folders and up to 12
findings a rule; `--json` has all of them. Exit 1 when there is a red finding.

**A host.** `storage_host.py` is staged as `<root>/envs/.tool/vibes_storage_host.py` and walks the
host root: every `asset.json`, sizes on disk (hard links once, symlinks not followed).

**Drive.** A Colab host walks its mount. Otherwise it is read from this machine over rclone:

- **Which login, and where it starts.** This machine's: the `local` host entry's `rclone_remote`
  (else `gdrive`), never the job host's. With a `drive_root` on that entry the path is spelled from
  there; with none, the login is started at My Drive (`,root_folder_id=root`), so a `gdrive:` that
  begins inside one repo's folder cannot make a nested path. A folder that is not there fails and
  names the fix. `--gdrive SPEC` is used as written.
- **One listing** (`rclone lsjson -R --fast-list`), and beside it one `rclone copy` of the
  `asset.json` files. About 20 s for 155 GiB and 45,000 entries (2026-12-25).
- **Adds:** the account's used, free and trashed space (`rclone about`), the repo's total against
  its budget, and the job outputs past their lease.
- The report changes nothing on Drive. Only [`--fix`](#fix-on-drive) deletes there.

**What it sees.** The root's own record declares the repo's share (on Drive its `budget_gib` is the
repo's budget, default 1 TiB). A folder with a record is an asset; folders below are walked only
for nested records; an `external:` record belongs to another repo and is not walked. A folder with
no record and a record somewhere below is a container, and each of its other children needs one.
`runs/` and `envs/` at a host root are the scheduler's. `cleanup-*.txt` at the root is ignored.

**Findings** (red unless said):

| Rule | What |
| --- | --- |
| `storage-undesignated` | no record and no parent record |
| `storage-bad-record` | bad JSON or fields, a cache without `rebuild`, a bad budget |
| `storage-no-lease` | scratch without `lease.until` |
| `storage-lease-expired` | `until` is past, or the `closes` ticket is closed in the local repo |
| `storage-over-budget` | over `budget_gib` (or `"budget": "10 GiB"`); the Drive repo total is a warning |
| `storage-keep-unbounded` | on a host only: `keep` with neither `budget_gib` nor `versions`. File it on Drive, then make it a cache or a checkout |
| `storage-keep-grown` | `keep` past twice its recorded `size_gib` |
| `storage-same-name` | Drive: two folders or files with one name in one folder, told at the highest level |
| `storage-nested-copy` | Drive: `projects/...` inside the repo's own folder |
| `storage-old-versions` | Drive, warning: more than current and previous of a product. Versions are sibling folders named `vN`, `<name>-rN` (or `-sN`, `-vN`), ids or dates; `jobs/` and `expired/` are not products |

**`--fix`** on a host: scratch past its lease (never record `this`) is deleted, and each cache
over budget loses units oldest first (by the newest mtime inside each) until it fits; a child
holding over half the cache with several entries (`hub/`) is opened up, at most three levels down.
An image shard cache (`segments/`) loses single segments. A unit that is, holds or sits in a folder
with record `this` is never taken. `keep`, `sync`, `archive` and `checkout` are never touched.
`--dry-run` lists.

### Fix on Drive

`storage --gdrive --fix [--dry-run] [--force]`, from this Mac, deletes expired scratch from the
repo's own Drive folder (no `SPEC`, not through a Colab mount; tests `test_drive_fix.py`). The
nightly `daily-expire.sh` runs it for each repo whose `scheduler.json` has a `driveRoot`.

- **What goes:** a folder under `jobs/`, `work/`, `scratch/` or `expired/` whose own `asset.json`
  says `scratch` with `lease.until` 3 days past or more.
- **What stays, with the reason printed:** expired scratch anywhere else (a run's record travels with
  its files, so a model's folder can hold a part that still says `scratch`: fix that record) or under
  a folder that says `keep`; a top folder of the repo (one path part); anything with a
  `keep`, an only copy (`record: this`), an `external:` record, a bad record, or a later or no lease
  date in any `asset.json` inside; a doubled name in it or above it; a nested copy of the Drive path;
  a folder still being filed. Old product versions are only reported.
- **How:** `rclone purge` to Drive's trash, restorable for 30 days. The record is read again just
  before; if it changed, the folder is skipped.
- Each delete is a dated line in `<state>/cleanup-<date>.txt` on this Mac.
- **Cap:** more than 50 folders or 200 GiB in one pass deletes nothing without `--force`.
- A job that keeps its scratch longer renews `lease.until`.

## Places (`places`)

`vibes-scheduler places` prints one table: this Mac's `.local`, each Slurm and ssh host of the
hosts file, every repo under `projects/` on Drive and the Drive account. `--with REPO` adds another
repo's `.local` and hosts to the same table. Each row has used GiB,
budget, the change since the last time `places` read that place (history in `<state>/places.json`,
200 checks) and the three biggest folders. An unreachable place is a row saying so. A host with a
`host_root` wider than the repo's folder gets a second row for the repo. It only reads
(`tests/test_places.py`). Under the table: the holds in force, for a repo with a fetch cache the
GiB in it that are unfiled or changed since filing, and a last line naming the places
over budget or grown by more than 20 GiB in a week. `disk-upkeep`'s `daily-expire.sh` ends its log
with it.

## Safe delete (`host rm`)

`vibes-scheduler host rm --host H PATH... [--replica-of LOCAL] [--why TEXT] [--dry-run]`, the same
core under `clean --older-than`, `storage --fix` and the budget pass (tests `test_safe_delete.py`).
Agents delete host folders with it, never with `rm` by hand.

- A `PATH` is absolute or relative to the host root, and must be a plain normalized path strictly
  inside the host root (or the host's `assets_home`); anything else is refused.
- **Link guard.** One `find` lists every link under `host_root` with its target, as written (a
  relative one taken from the link's folder) and as resolved (through other links); a path that a
  link outside it points into either way is refused: "a product lives here: move it to its record
  or an asset, then repoint". Links between folders named in one command do not count, so a chain of
  old builds goes in one command; one that stays keeps what it links to. A host that cannot list
  them keeps everything (`links.py`, `test_links.py`).
- A [held](#holds) run is refused; `--force` removes it anyway.
- **Replica proof.** With `--replica-of`, `rsync -rn --ignore-existing --out-format=%n
  host:PATH/ LOCAL/` must list no file (nothing exists only on the host); with several paths,
  `LOCAL` is their parent and each is compared with `LOCAL/<name>`.
- Each deletion appends a line to `<root>/cleanup-<date>.txt` on the host: the time, the path,
  its size (`du -sk` before), who (`host rm`, `clean`, `storage --fix` or `budget`) and why.
- After the pass, broken links that were not broken before are a warning. Exit 1 when anything was
  refused. Colab hosts are refused.
