# Drive: one Google Drive volume

`vibes_store.drive` is the one way code reaches the owner's Google Drive: a folder on Drive,
reached through a **mount** (Colab's `/content/drive/MyDrive`, or any host with one) or through an
**rclone remote** (the Mac, a cloud GPU), with the same operations either way. Stdlib only; rclone
is a subprocess. No Google client in the core: the by-id service-account reader is a separate,
read-only module ([below](#the-service-account-reader)).

Which identity to use on which machine, and what each can see: the `google-drive` skill.

## API

- `volume(*, mount=None, remote=None, path="", run=None) -> DriveVolume`: resolve from settings.
  `mount` given: `MountVolume(<mount>/<path>)`; else `remote` (a name such as `gdrive`, or
  `gdrive,root_folder_id=root`): `RcloneVolume("<remote>:<path>")`; neither: `DriveError`.
- `from_spec(spec)`: `rclone:<remote>:<path>` is rclone, anything else a mounted folder (the
  scheduler's `env_cache` spec).
- `DriveVolume` (paths relative to the volume, `/`-separated, no `..`):
  - `exists(rel="")`, `ls(rel="", *, recursive=False, sizes=True, files_only=False, include=None,
    hashes=False) -> [Entry]` (`Entry(path, size, is_dir, mtime, md5, id)`; `mtime` is 0.0 from
    rclone). `include` is a glob on the relative path (rclone `--include` semantics: `*` stays in
    one part, `**` crosses, no `/` matches the name at any depth; the mount filters alike).
    `hashes=True` fills `md5` (rclone `--hash --hash-type md5`; a mount computes it) and `id`
    (rclone's Drive file id; None on a mount).
  - `read_bytes(rel)`, `read_json(rel)`; `write_bytes(rel, data)`, `write_json(rel, obj)`
  - `copy_in(local, rel="")`, `copy_out(rel, local)`: a file, or a folder's contents
  - `move_in(local, rel="")`: `copy_in`, then nothing is left local (rclone `move
    --delete-empty-src-dirs` / `moveto`; a mount copies, then deletes)
  - `delete(rel)` (one file; missing is fine), `child(rel)` (a volume one folder down)
  - `copy_in_command(local, rel="", *, dry_run)`, `copy_out_command(rel, local, *, dry_run)`: the
    folder copy as one shell line for the machine that holds the volume (`cp -a` on a mount,
    `rclone copy` otherwise); the scheduler's `gdrive stage|pull` prints these.
  - `parity(local, rel="") -> Parity`: every file under `local` against the Drive folder by name
    and size: `only_local`, `only_drive`, `size_differs` (`(path, local, drive)`), `ok`, `lines()`.
- `wait_for_mount(path, timeout, *, say=None, sleep=time.sleep, step=5, every=300) -> bool`: says
  `waiting for Drive mount at <path> (up to Ns; on Colab the owner mounts it: colab drivemount -s
  <session>)` at the start and every `every` seconds, and `Drive is not mounted at <path> after
  Ns` when it gives up. football-scans' `media_guides_long.sh` greps `waiting for Drive mount` to
  open `colab drivemount` in a Rex pane, so that phrase stays.
- `DriveError` (an `OSError`): an rclone call failed; the message has its exit code and stderr tail.

## Writes never show half a file

- **Mount:** `write_bytes` and `copy_in` write `.<name>.tmp-<pid>` beside the target, then
  `os.replace`. A stray temporary is recognizable by that name (the scheduler's tier eviction
  removes ones a day old).
- **rclone:** `rcat` and `copyto` go straight to the name: Drive commits an upload whole, so no
  temporary and no `moveto`.

## Facts (measured on Colab, 2026-12-18)

- **The Colab Drive mount is the standard way for a Colab job to read and write Drive** (owner,
  2026-12-21); the agent opens its consent step in a Rex pane, expected and proper, never avoided
  (`packages/scheduler/docs/scheduler.md`, "Google Drive on a Colab VM").
- The Colab Drive mount (`/content/drive/MyDrive`) acts as **the owner**, and renames on it
  work: write-temp-then-rename is safe there.
- A **service account cannot create** files in My Drive (403 `storageQuotaExceeded`), but it can
  overwrite files the owner made. Writes on a Colab VM go through the mount, never the service account (rclone writes are for the Mac).
- **Never put the owner's rclone token on a VM.** rclone with the owner's token is for the Mac (and
  hosts the owner controls); a VM reads by mount or by the service account.
- From the Mac, `gdrive:` remotes are rooted by folder id at the repo folder (`projects/<repo>`),
  so `gdrive:` *is* `projects/<repo>`; My Drive's root is `gdrive,root_folder_id=root:`.
- rclone reading Drive on Colab killed two VMs within minutes (football-scans, 2026-12-15); on
  Colab use the mount (reading may also use the read-only service-account reader); tecmo-super-bowl lost
  several L4 runs to it on 2026-12-21.

## Standalone on a host

`drive.py` imports nothing from the package, so vibes-scheduler stages it on a host as
`vibes_drive.py` beside `vibes_env_store.py`, which imports `vibes_store.drive` and falls back
to `vibes_drive` (host `python3` 3.10 or later). Keep it stdlib only and free of
package-relative imports.

## The service-account reader

`vibes_store.drive_sa.ServiceAccountReader(key=None)`: `download(file_id, out, *, md5=None)`
streams one Drive file by id with a read-only service-account key (`key`, default
`$GOOGLE_APPLICATION_CREDENTIALS`) to `out` through a temporary and a rename, and checks Drive's
md5 when given (`md5_of(path)`). It needs `google-auth` with `requests`, imported only when a
session is opened (the job installs it). It never writes to Drive and is not a `DriveVolume`:
it addresses files by id, which a listing from the Mac supplies (`rclone lsjson --hash`).

## Callers

- vibes-scheduler: `gdrive stage|pull` (`transports.GDriveTarget.volume()`), the env store's
  Drive tier (`env_store.Tier` over a volume), `storage --gdrive` from the Mac (`rclone_rows`).
- football-scans (to move): `tools/media-guides/src/media_guides/drive.py`,
  `tools/rented-gpu/jobs/media_guides_drive.py` and `media_guides_run.sh` (mount wait),
  `packages/ocr-paddle/src/ocr_paddle/drive.py` (the service-account reader), rclone calls in
  `tools/rented-gpu/jobs/media_guides_{long,chunks}.sh`.
