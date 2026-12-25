# Jobs that read and write Drive

A job owns both directions: it fetches what it needs from Drive and files its results where they
belong. The Mac may sleep, drop its connection or fill its disk, and the job doesn't notice.

**The test:** once the job has started, could the Mac be off until it ends, with the results in
their final place? If a person or a Mac script still has to pull, merge, copy or register
something, that step belongs in the job.

## The shape

1. **Inputs** are on Drive, packed and pinned by version. The job copies them to the machine's own
   disk, checks md5, and works there.
2. **Outputs** go to Drive as each part finishes, never all at the end.
3. **The receipt goes last** (`DONE`, or a manifest with checksums).
4. **A rerun reads the receipts on Drive** and skips finished parts, so a lost machine costs one
   part.
5. **Filing the result is the job's last step**: outputs in their final folder, checks run, then
   the receipt. Progress is a small heartbeat file on Drive, so watching needs no ssh.
6. **The Mac pulls nothing it needs.** Logs and metrics may come home for reading. `download_to` is a leased scratch folder,
   never a product folder: a pull once replaced product folders and lost about 12,000 pages
   (2026-12-17).

Smoke and burn-in runs write to their own folder, so they are never mistaken for the real output. That folder
is scratch: it goes a day after the run ends.
A training job sends its chosen checkpoint to Drive, not every epoch, and no weights to the Mac.

## Where outputs go

| Output | Folder | How it becomes current |
| --- | --- | --- |
| A whole new version (a model, a dataset) | `<product>/<version>/` | the receipt; readers take the newest complete version, or the one they pin |
| Part of a growing product (OCR pages, scores) | `<product>/parts/<run>/` | the receipt; readers read all complete parts, and the newest wins for one key |
| A trial, smoke or burn-in | `jobs/<job>/outputs/<run>/` | never; it has a short lease |

Parts replace merging. Two machines can add to one product at once, neither has to see the
other's files, and a bad run is removed by deleting its folder. When parts pile up, a job that sees
every file compacts them into a new version.

An index such as `manifest.json` is rebuilt from the receipts. Two machines never edit one.

## With the scheduler: a `drive` section

Start a new job with `vibes-scheduler new parts|result NAME`, not from a copy of the last one. Its spec
has a `drive` section, so you write none of the moving yourself. The scheduler's code on
the machine fetches the inputs, files each finished folder, checks it and writes the receipt:

```json
"drive": {"reads": {"model": "card-join/models/loop-s06"}, "writes": "card-join/scores", "run": "${RUN}"}
```

The script reads `$DRIVE_IN_MODEL` and uses `part_done`, `part_open` and `part_close` from `$JOB_LIB` to
skip filed parts and mark finished ones. Container jobs work the same way. A registered `assets`
version the host lacks also comes from Drive (`assets publish` puts it there). All of it:
[drive-jobs.md](../../../packages/scheduler/docs/drive-jobs.md). The sections below are for jobs
that do not use it: `queue` and `serve` jobs, and older ones.

## Colab

Starting the job includes opening the approval pane (the command is in the
[skill](../SKILL.md)), with a `drive` section too. A scheduler queue job can do it with `on_mount_wait`.

Without a `drive` section, wait for the mount at the start. The phrase `waiting for Drive mount` is what the scheduler and
driver scripts look for, so keep it.

```sh
ROOT=${DRIVE_ROOT:-/content/drive/MyDrive/projects/<repo>}
waited=0
until [ -d "$ROOT" ]; do
  [ "$waited" -ge "${MOUNT_WAIT_SECONDS:-3600}" ] && { echo "Drive is not mounted at $ROOT" >&2; exit 3; }
  [ $((waited % 300)) -eq 0 ] && echo "waiting for Drive mount at $ROOT"
  sleep 30; waited=$((waited + 30))
done
```

Copy a finished part to a temporary name, rename it, and write `DONE` after the last one. The mount uploads
later than it says it wrote: before stopping the session, run `drive.flush_and_unmount()` there, then confirm
from the Mac that the files and receipt are on Drive.

## The 5090 and rented machines

- **Read and write with `gdrive:`**, the machine's own login: `rclone copy`, or
  `vibes_store.drive`. It sees every file, whoever wrote it. Write into that run's own folder (above).
- Jobs still on the service-account key and `gdrive-pod:` move to it when next changed. Until then,
  never let `gdrive-pod:` decide what is missing.
- Large sets go much faster with parallel streams. One 6.4 GB set took 17 s on a pod with
  `rclone copy --transfers 4 --multi-thread-streams 8`; one stream ran at 30 MB/s.
- Measured on the 5090 (2026-12-21): a 33-49 MB file in about 8.5 s with the key.

## The Mac

- Copying: `rclone copy`, then `rclone check --one-way`.
- Reading a product: copy the needed files into `.local/cache/<product>/` with an `asset.json`
  lease and a budget. Don't mirror whole products.
- Big inputs built on the Mac: write them compressed, upload, check, and delete the local copy.
  JSONL text often shrinks 10 times or more with zstd.

## Limits

- 750 GB uploaded per account per day, copies included; then uploads stop for about 24 hours. Google states
  this for Workspace accounts; we assume it for ours.
- 500,000 items in one folder, and folders at most 100 deep.
- 5 TB per file.
- About 2 new files a second (rclone's figure). Ten thousand small files is over an hour.
- 403 `userRateLimitExceeded` or `rateLimitExceeded`, 429 and 5xx: retry with growing waits.
  rclone does this by itself.
- Deleted files go to the trash and still use storage until it is emptied or 30 days pass.

## Before the first real run

- [ ] The identity can see every input: its file count matches the Mac's.
- [ ] No other identity writes the output folder.
- [ ] The smoke run's outputs and receipt were seen on Drive from the Mac.
- [ ] A rerun skips finished parts.
- [ ] Nothing on the Mac has to run after the job for its results to be usable.
- [ ] Anything pulled to the Mac has a lease, and is not weights or bulk output.
