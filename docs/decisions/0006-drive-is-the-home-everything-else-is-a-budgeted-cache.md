# 0006: Drive is the home; every other disk is a cache with a budget

- Status: accepted 2026-12-26. The owner: "The google drive is the heart of it; durable and secure", "The
  local mac is the orcestrator, not the repository", and 10 GB per project (2026-12-25)
- Date: 2026-12-25
- Ticket: [261225-standards-drive-home-budgets-portable-jobs](../../.devnotes/tickets/open/261225-standards-drive-home-budgets-portable-jobs.md)
- Changes [0005](0005-storage-lifecycle-and-friendly-tools.md): five volumes become one home and two caches

## Context

The owner, 2026-12-25: "Google Drive is really the one we should use"; "disk continues to grow
unbounded on the 5090 and the Mac and the Google Drive"; the USB archive should be unplugged.

Measured that day:

- **Mac:** the nightly expiry looked at 56 legacy-repo folders and removed none. A folder named anywhere in the
  repo's code is skipped for good, whatever its lease says.
- **5090:** 631 GiB of job folders. 158 smoke and burn-in runs held about 117 GiB, each with its own
  Python environment. The rest is mostly `keep` with no budget and no end date.
- **Drive:** 268 GiB of 20 TiB, and nothing checks it. The storage doctor cannot find the folder from
  the Mac, because the Mac's login starts inside it.
- **USB archive:** 660 GiB, one machine, slow. The same USB drive carries a Time Machine volume.
- **NAS (`shared`):** a 2012 Synology with 240 MB of memory and 256 GiB free, already a Time Machine target.

Google's documentation (read 2026-12-25): shared drives are for work or school accounts only; My Drive
has no per-folder quota, so a folder per project is the normal way and budgets are ours to keep. Trash
counts against storage for 30 days. Drive for desktop streams through macOS, which decides the size of
its cache, so it cannot be bounded.

## Decision

1. **One home.** A dataset, model, label set or job result has its record on Google Drive, under
   `My Drive/projects/<repo>/`, unless it is in git or on Hugging Face. The path is spelled the same on
   every machine: `gdrive:projects/<repo>/...`.
2. **Every other disk is a cache with a budget.** Losing one costs time, never data.

   | Place | Holds | Budget (first numbers, revisit with use) |
   | --- | --- | --- |
   | Mac, each project folder | the whole checkout: code, `.venv`, `node_modules`, `.local/`, worktrees | 10 GiB (owner, 2026-12-25: "10gb per project") |
   | 5090 `~/gpu-jobs` | runs, environments, model caches, inputs | 400 GiB in all, and 150 GiB free |
   | Colab, rented pods | one job's files | gone with the machine |
   | Drive `projects/<repo>/` | the record | 1 TiB per repo is a question, not a wall |

3. **`keep` is only valid where the record is**, which is Drive. On the Mac and on a job host a folder is
   `cache` (with a budget), `checkout` (with a lease), `scratch` (with a lease) or a run. A working
   database is the one exception on the Mac: it stays, with a snapshot on Drive.
4. **A practice run is scratch.** A smoke or burn-in folder goes one day after it ends, sooner when the
   full run of the same job has finished. A full run goes three days after its results are on Drive.
5. **Over budget has a consequence.** The daily pass evicts the least recently used cache and expired
   scratch. If that is not enough, `run` refuses new work for that repo on that host and names the
   biggest folders. Nothing whose only copy is there is ever evicted: it is filed on Drive first.
6. **Being named in code does not make a folder permanent.** After its lease the folder is filed on Drive
   and removed; the reader fetches it back by the same path.
7. **Drive has upkeep too.** Weekly: size against budget, trash, two folders or files with one name,
   job outputs past their lease, versions beyond current and previous. New results get a new path; a
   file is not overwritten in place.
8. **The USB archive retires.** Its contents move to Drive, checked by md5. The drive is then unplugged
   and kept as a cold copy; nothing on it is deleted.
9. **The NAS is not a job disk.** It is too slow and nearly full. It keeps doing backups.
10. **Not adopted:** Drive for desktop (its cache cannot be bounded), Cloud Storage buckets (a cost per
    download, for room we already have), a second record elsewhere.

11. **Each kind of local data has a default** (2026-12-26): the
    [machine contract](../../skills/disk-upkeep/references/contract.md) says, for every broad kind, what to
    do and what may stay on the Mac. More than 10 GiB for one purpose is the owner's decision.
12. **Old code leaves too** (2026-12-26): what no longer serves a repo goes to its private `<repo>-parked`
    repo with a note, not a folder in the tree.

## Consequences

- **Easier:** one place to look, one path on every machine, any job host can start from nothing.
- **Harder:** a reader on the Mac fetches before it reads. Folders of many small files have to be packed
  first, because Drive creates only a few files a second.
- **Revisit if:** Drive's limits get in the way of real jobs, or a budget refuses work it should not.
