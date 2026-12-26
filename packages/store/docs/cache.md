# The fetch cache: `.archive/<path>`, read from Drive on request

A repo's record is `My Drive/projects/<repo>/<path>`. Code keeps reading `.archive/<path>`;
`.archive` links to a folder under `.local/`, and `vibes_store.cache` brings paths into it when
asked. Nothing downloads by itself, and a reader has no fallback: a path that is not here fails,
with a line that names the command (ADR 0006).

## Declared once, in `storage/homes.json`

```json
{
  "cache": {
    "drive": "gdrive,root_folder_id=root:projects/<repo>",
    "dir": ".local/archive",
    "budget_gib": 25,
    "keep_free_gib": 15,
    "exclude": ["roms", "*.iso"]
  }
}
```

`drive` is the rclone folder of the record, `dir` the folder under `.local/` the copies go to,
`budget_gib` what it may hold, `keep_free_gib` (default 15) the free space a fetch leaves.
`exclude` (optional) lists what is never filed: patterns, matched without case against a file's
name, any folder's name, or the path under the cache. Game ROMs (`*.nes`, `*.sfc`, `*.gb` and the
like, `ROMS` in `cache_base.py`) are always on that list; a ROM inside a zip is not seen, so list
its folder. A vibes-store older than this key refuses the file.

`elsewhere` (optional) is for a folder whose record already has another path on Drive:
`{"model-inputs": "assets/model-inputs"}` reads and files `.archive/model-inputs/...` there, so the
data has one home. The longest matching path wins. Listing or fetching a folder above it does not
include it.

Switching a repo over: bump vibes-store (an older one refuses the `cache` key), add `cache`, file
what only `.archive` has, then make `.archive` a link to `dir`, `refresh`, and `fetch` what is read every
day (current models, pointers, small datasets), here and in the repos that read this one.

## Commands

`uv run python -m vibes_store.cache <command>`, paths as `.archive/<path>` or `.local/<path>`.

| Command | What it does |
| --- | --- |
| `fetch <path>... [--until 2026-12-31]` | a file or folder from the record to the same path, checked by md5; `--until` keeps it from `evict` through that day (31 days at most) |
| `missing <path>...` | one line per path that is not here, exit 1; no network |
| `file <path>... [--pack/--no-pack]` | finished files or folders to the record, checked there; four at a time, and one that fails is a `failed:` line and stops none of the others |
| `file --unfiled [--idle 12h] [--dry-run]` | everything in the cache folder that is nowhere else |
| `refresh` | list what Drive holds, for `missing`; `file --unfiled` does it each night |
| `status` | what is here: size and last use, then how much is unfiled and changed |
| `evict [--dry-run]` | back under the budget: least recently used first, units under 8 MiB last |
| `evict <path>... [--held]` | what you are done with goes now, also a part of a folder, and also when used lately; the rest of the folder stays known |
| `--list <file>` | for `fetch`, `missing` and `evict`: more paths, one a line |

From Python: `missing(path)` returns that line or None, and `require(path)` returns the path or
raises `FileNotFoundError` with the line. Both say nothing in a repo without a `cache`. A path
helper that also builds paths to write to calls them only where it reads.

## Guarantees

- **Commands beside each other.** Commands on different folders run at the same time; one on the
  same folder, or on a folder above or below it, waits and says so. `evict` passes over a folder
  another command has. Downloads that run together leave the free space together.
- **No half folder looks whole.** A new folder arrives by one rename. A merge into a folder that
  exists, and a parent folder made only to hold a fetched one, are marked not whole, and `missing`
  says so. A folder a program made by writing into it is checked against the last list of what
  Drive holds (`refresh`): when Drive has more in it, `missing` says so. Without a list, or for a
  file added to Drive since, it cannot know: run `refresh` when switching a repo over.
- **A changed local file is never overwritten**: `fetch` stops and names it when it is in the path
  you asked for. Elsewhere in the same pack it stays, with a note, and does not stop you. A file
  that changed on Drive and not here is downloaded again. An `asset.json` is about its folder and
  is never a change: filing writes Drive's copy with the date and counts, and yours stays as it is.
- **Drive is never replaced.** `file` accepts what is there and the same, and refuses a different
  file: use a new path.
- **A changed file is kept, not filed.** A file that differs from what Drive has at its path
  (rewritten after it was filed or fetched, or written over a path Drive already holds) stays
  local: `file --unfiled` and `status` call it `changed since it was filed` and count its bytes,
  and `evict` never removes it. To keep that version, move it to a new path. A program that
  rewrites a file in place writes to `.local`, not `.archive`.
- **A half-filed folder is refused.** While filing, the Drive folder holds `_filing`; `fetch`
  refuses it until `file` is run again and finishes.
- **One mkdir before a parallel copy**, and one command at a time makes folders on Drive, since
  two copies can each make the parent folder.
- **Eviction removes only what Drive has** with the same md5, keeps what was used in the last
  12 hours or is open, and keeps changed or unfiled files. `evict` exits 1 when still over. A
  folder that loses a filed part is marked not whole, so its reader is told to fetch it.
  It asks from one listing of the repo's Drive folder, made again after 10 minutes, so thousands
  of small units take minutes. A file that changed on Drive since then is kept.
- **A held folder stays.** Something a job or a person needs for days: `fetch <path> --until
  <day>`, also when it is already here (a folder made here is filed first). `status` shows it, and
  `evict` names it when the cache is still over its budget.
- **`evict <path>` removes only what Drive has** too, checked by md5. What is open, held (`--until`;
  `--held` removes it) or different from Drive stays, with a line that says why, and it exits 1.
- **Filing needs little room.** The pack is made here before it is sent, and checked by reading it
  through, not by unpacking it. It is refused when it could leave under 5 GiB free.
- A symlink inside a folder cannot be filed.

## Filing what was written here (`file --unfiled`)

Programs write into `.archive`; this files those writes, so that `evict` can later free them.

- **Which files:** those in the cache folder that nothing fetched or filed, not excluded.
  `.DS_Store` and `asset.json` outside a new folder are not data.
- **Units.** The highest folder at depth 2 or more that holds nothing tracked and is not on Drive
  goes whole, with its `asset.json`, packed by the usual rule. Elsewhere only the new files go,
  into their folders.
- **Finished only.** A unit waits until nothing in it was written for `--idle` (12h) and nothing
  in it is open. When the open files cannot be listed, nothing is filed.
- **One unit failing does not stop the others.** Each failure is a line, and the exit code is 1.
  Changed files and left-out files are lines too, not failures.
- Its filed files count as last used when last written, so `evict` may take them the same night.
- Each unit is locked by itself, so a `fetch` waits only for an upload of the same folder.

## Adding to a folder Drive already has

A new file goes beside what is there, never into it. In a packed folder it is a loose file next
to the pack, and `fetch` brings the pack and the loose files. A new subfolder is filed as any new
folder (it may be a pack of its own). Many new files directly in a packed folder go one by one,
at Drive's two a second. A path inside a packed folder comes from the pack and from
the loose additions under it. A vibes-store older than 0.13 brings only the loose files of such a
subfolder, so bump every repo that reads the record. The folder's `asset.json`
is not rewritten, so its file and byte counts are those of the first filing.

## Many small files

Drive creates about two files a second. A new folder of 200 files or more, averaging under 4 MiB,
is filed as `_pack-<md5>.tar.zst` and `_pack.json` (each file's size and md5). The pack is
unpacked and compared before it is uploaded, and the index goes up last. `fetch` unpacks it, so a
reader sees the same files. Needs a `tar` with `--zstd`. `--pack` and `--no-pack` override the
rule for a new folder.

**Ask for the paths you read.** `fetch <folder>/a <folder>/b` leaves only those two here, and
`missing` still says that `<folder>` is not whole. The pack itself is downloaded once: up to
1 GiB, it waits two hours in `.vibes-cache/packs` for the next path from it. So a reader that
needs 95 of 220 label rounds names the 95, and 0.65 GB lands here in place of 6.2. In code,
`missing_of(paths)` is `missing` for many: one line, with the one command for all that is not here. Under
`.local/` a path inside a pack still brings the whole folder.

A filed folder gets an `asset.json` (`keep`, its owner, purpose, rebuild, date, file and byte
counts). A fetched `.local/` folder gets one that says `cache`, so the nightly expiry leaves it
to `evict`.
