---
title: "scheduler: queue jobs (a work queue on Drive, the product as receipts, one proven name, a declared mirror)"
status: open
track: standards
from: owner (2026-12-18, football-scans storage overhaul domain review)
labels: [scheduler, colab, google-drive, queues]
created: 2026-12-18
updated: 2026-12-18
links:
  - 261216-standards-scheduler-gdrive-volume.md
---

## Why

Long work queues are written per tool, in bash and Python, each mixing several domains:
football-scans' `tools/rented-gpu/jobs/media_guides_long.sh` (Mac orchestration, a Rex prompt for
the Drive mount, rclone parity checks, the archive mirror, the trust ladder) and the
`background_queue.py` family (`paddle18_queue`, `marker_queue`: host receipts, submit-on-idle,
STOP). 2026-12-18 showed the cost: a fresh run name per run made each a new, untrusted key, so the
driver failed three times; deleting the host receipts of a finished queue would have made a
restart re-read 39k pages.

## Do

A job kind the scheduler runs to the end of a queue: `"queue": {"file": "<drive path>",
"receipts": "<product path>", "chunk_hours": N}`. The queue lives on Drive, the VM computes what
is left from the product (not from host receipts), the run name is stable per queue (the ladder
runs once), each chunk restarts on a dead session, and a mirror to another volume is a declared
step. Then football-scans retires `media_guides_long.sh` and the bash chunk drivers.

## Built (2026-12-18, scheduler, branch feat/queue-jobs)

The spec grew from the filing's `file`/`receipts` to `items`/`done`/`left` (the repo's hook) plus
`chunk_hours`, `max_failures`, `mirror`, `python`, `drive`, `mount_wait_s`, `on_mount_wait`;
`vibes-scheduler queue run|status`. Docs: `packages/scheduler/docs/scheduler.md#queue-jobs`.

What moved into the scheduler (plumbing) and what stays in the repo (domain), from football-scans'
`media_guides_{long,chunks,run}.sh`, `media_guides_drive.py` and the `background_queue` family:

| Plumbing, now the scheduler's | Domain, stays in the repo |
| --- | --- |
| one stable run name; the ladder once (rungs read from the trust file) | the queue file (`media-guides todo`: which pages, tiers, seasons) |
| chunks back to back, `max_failures` in a row stop, a green chunk that did nothing is a failure | `left`: which items the product holds (`OcrPages(product).pages(source)`) |
| dead Colab session (watchdog: `colab status`; a live one gets its stale ssh slot back) | how a page becomes a receipt (`pack_runs` into the product on Drive, every SHIP_SECONDS) |
| the Drive mount wait on the VM (`waiting for Drive mount`), and a Mac hook to ask for it | the guides as inputs (`drive-mount` links, `drive-api` prefetch) |
| what is left counted on the VM from the product, before and after each chunk | the OCR itself (`paddle_run.sh`, vLLM, workers) |
| the archive mirror after each chunk (`parity`, copy, `parity`; never deletes) | |
| stopping the Colab session when the queue is done or stopped | |

Not covered: the 5090's `background_queue` rules (submit-on-idle, the yield, a systemd loop on
the host) stay football-scans'; `paddle18_queue` plans from host receipts, the pattern this
replaces, so it moves only when its receipts are the product.

## Migration: media_guides_long.sh -> queue job (football-scans, after its live queue ends)

Never mid-run: the live `media_guides_long.sh` keeps its queue to the end. Then, in one PR:

1. Bump `vibes-scheduler` to the release carrying `queue` (vibes-store unchanged by it).
2. `media-guides-paddle18.json` gains
   `"queue": {"items": "gdrive:media-guides-ocr/queue/${QUEUE}.txt", "done":
   "gdrive:media-guides-ocr/pages", "left": "media_guides_drive:left", "python":
   "/workspace/ocr18-venv/bin/python", "chunk_hours": 21, "max_failures": 3, "mirror":
   [".archive/media-guides-ocr/pages"], "drive": "gdrive:", "on_mount_wait": "rex split
   --split=below -- zsh -c 'colab drivemount -s {session}; read'"}`, and `PYTHONPATH` in `env`
   with the jobs folder beside the two uploaded packages. Keep `name` as `mg-paddle18-${CHUNK}`
   run with `--set CHUNK=q-<queue>`: the same name keeps the earned trust key (`queue` and the
   `QUEUE_*` names do not enter the key).
3. `media_guides_drive.py`: `remaining` becomes `left(items, done) -> list[str]` (no files
   written); `pack` stays.
4. `media_guides_run.sh`: drop the mount wait, the `remaining` call and the "queue is done" exit;
   `PAGES_LIST=$QUEUE_LEFT`, `sources.txt` derived from it, `RUN_SECONDS=$QUEUE_CHUNK_SECONDS`;
   the packer stays.
5. Retire `media_guides_long.sh` and `media_guides_chunks.sh`: start with
   `uv run vibes-scheduler queue run tools/rented-gpu/jobs/media-guides-paddle18.json --host
   colab-l4 --set QUEUE=<name> --set CHUNK=q-<name>` and read `queue status` with the same
   `--set`s. Writing the queue file (`media-guides todo`, then a copy to Drive) stays a repo
   step before the first run.
6. The archive mirror becomes a copy, not `rclone sync`: files dropped from the Drive product
   stay in the archive copy until removed by hand.

## Log

- 2026-12-18: filed from the football-scans domain review (domain 4).
- 2026-12-18: built in vibes-scheduler (`queue` field, `queue run|status`); the football-scans migration above waits for its live queue to end.
- 2026-12-18 16:00 (football-scans, review of 0.25.0): follow-up before the first long queue: each `--rerun` moves the last chunk's outputs aside on the VM and nothing removes them, a slow disk leak over a long Colab session; the loop should delete the moved-aside folder once its pages are counted (or not move it at all, since outputs reach the product on Drive). Fix with football-scans' migration.
