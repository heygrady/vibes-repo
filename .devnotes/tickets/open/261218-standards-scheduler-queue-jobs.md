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

## Log

- 2026-12-18: filed from the football-scans domain review (domain 4).
