"""A queue job's spec and what the launcher stages for it (docs/scheduler.md#queue-jobs).

```json
"queue": {"items": "gdrive:media-guides-ocr/queue/${QUEUE}.txt",
          "done": "gdrive:media-guides-ocr/pages", "left": "media_guides_drive:left",
          "python": "/workspace/ocr18-venv/bin/python", "chunk_hours": 21, "max_failures": 3,
          "mirror": [".archive/media-guides-ocr/pages"]}
```

A path is `gdrive:<rel>` (under the repo's Drive folder, `projects/<repo>/<rel>`: the host's
Drive mount on the VM, rclone on the Mac) or a host path (`/workspace/...` is rewritten like
every job path). The scheduler owns the loop; what is left (`left`) is the repo's.
"""

from __future__ import annotations

import shlex
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from vibes_store import drive

from . import queue_host
from .repo import Host

GDRIVE = "gdrive:"
HELPER = "vibes_queue.py"
JOB_RUN = "queue-run.sh"  # the job's own run step, under the queue wrapper's run.sh
QUEUE_DIR = "queue"  # in the run folder: left.txt, state.json, EMPTY
DEFAULTS = {"chunk_hours": 6.0, "max_failures": 3, "mount_wait_s": 3600}


@dataclass(frozen=True)
class QueueSpec:
    items: str
    done: str
    left: str
    chunk_hours: float
    max_failures: int
    mirror: tuple[str, ...]
    python: str
    mount_wait_s: int
    drive: str | None  # the Mac's rclone spec for the repo's Drive folder (default by host)

    @classmethod
    def of(cls, job: dict[str, Any]) -> QueueSpec | None:
        q = job.get("queue")
        if not isinstance(q, dict):
            return None
        return cls(
            items=str(q.get("items") or ""),
            done=str(q.get("done") or ""),
            left=str(q.get("left") or ""),
            chunk_hours=float(q.get("chunk_hours") or DEFAULTS["chunk_hours"]),
            max_failures=int(q.get("max_failures") or DEFAULTS["max_failures"]),
            mirror=tuple(str(m) for m in q.get("mirror") or []),
            python=str(q.get("python") or "python3"),
            mount_wait_s=int(q.get("mount_wait_s") or DEFAULTS["mount_wait_s"]),
            drive=str(q["drive"]) if q.get("drive") is not None else None,
        )


def mount_problem(job: dict[str, Any], conf: Host) -> str | None:
    """Why the queue's Drive paths cannot be read on this host, or None."""
    raw = job.get("queue")
    paths = [raw.get("items"), raw.get("done")] if isinstance(raw, dict) else []
    if conf.gdrive_mount or not any(str(p or "").startswith(GDRIVE) for p in paths):
        return None
    return (
        f"queue paths on Drive need a Drive mount on {conf.name} (`gdrive_mount`); a VM "
        "never gets the owner's rclone token"
    )


def problem(job: dict[str, Any], conf: Host) -> str | None:
    """Why a job's `queue` cannot run on this host, or None (no queue: None)."""
    raw = job.get("queue")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        return "`queue` must be an object (items, done, left, chunk_hours, ...)"
    known = {*DEFAULTS, "items", "done", "left", "mirror", "python", "drive", "on_mount_wait"}
    unknown = sorted(set(raw) - known)
    if unknown:
        return f"queue: unknown field(s) {', '.join(unknown)}"
    q = QueueSpec.of(job)
    assert q is not None
    missing = [k for k in ("items", "done", "left") if not getattr(q, k)]
    if missing:
        return f"queue needs {', '.join(missing)}"
    if q.chunk_hours <= 0 or q.max_failures < 1:
        return "queue.chunk_hours must be over 0 and queue.max_failures at least 1"
    hours = float(job.get("max_hours") or 12)
    if q.chunk_hours > hours:
        return f"queue.chunk_hours ({q.chunk_hours:g}) is past the run's max_hours ({hours:g})"
    unmounted = mount_problem(job, conf)
    if unmounted:
        return unmounted
    if q.mirror and not q.done.startswith(GDRIVE):
        return "queue.mirror copies a Drive product: `done` must be a gdrive: path"
    if job.get("serve"):
        return "a server job cannot be a queue job"
    return None


def host_path(path: str, conf: Host, label: str) -> str:
    """Where a queue path is on the host: `gdrive:<rel>` under the mount, else as written."""
    if path.startswith(GDRIVE):
        rel = path[len(GDRIVE) :].strip("/")
        return f"{conf.gdrive_mount}/projects/{label}/{rel}".rstrip("/")
    return path


def mac_volume(path: str, q: QueueSpec, conf: Host, label: str) -> drive.DriveVolume:
    """A `gdrive:` path as the Mac reaches it: rclone at `queue.drive` (football-scans' `gdrive:`
    is already rooted at its repo folder), else `<rclone_remote or gdrive>:projects/<repo>`."""
    base = q.drive if q.drive is not None else f"{conf.rclone_remote or 'gdrive'}:projects/{label}"
    vol = drive.RcloneVolume(base)
    rel = path[len(GDRIVE) :].strip("/")
    return vol.child(rel) if rel else vol


def env_for(
    q: QueueSpec, conf: Host, label: str, name: str, remote: str, mode_hours: float
) -> dict[str, str]:
    """The `QUEUE_*` names in job.env: what the helper reads and the job's run step may use."""
    qdir = f"{remote}/{QUEUE_DIR}"
    env = {
        "QUEUE_NAME": name,
        "QUEUE_ITEMS": host_path(q.items, conf, label),
        "QUEUE_DONE": host_path(q.done, conf, label),
        "QUEUE_LEFT_HOOK": q.left,
        "QUEUE_PYTHON": q.python,
        "QUEUE_DIR": qdir,
        "QUEUE_LEFT": f"{qdir}/left.txt",
        "QUEUE_CHUNK_SECONDS": str(int(min(q.chunk_hours, mode_hours) * 3600)),
    }
    if any(p.startswith(GDRIVE) for p in (q.items, q.done)) and conf.gdrive_mount:
        env["QUEUE_MOUNT"] = conf.gdrive_mount
        env["QUEUE_MOUNT_WAIT_S"] = str(q.mount_wait_s)
    return env


def wrapper() -> str:
    """run.sh for a queue job: count what is left (nothing: done, no run), run the job's own step
    (`queue-run.sh`), count again. The job reads its work from `$QUEUE_LEFT`."""
    py = '"${QUEUE_PYTHON:-python3}"'
    return f"""#!/bin/bash
# vibes-scheduler queue wrapper: what is left comes from the product, never from host state
here=$(cd "$(dirname "$0")" && pwd)
rm -f "$QUEUE_DIR/state.json" "$QUEUE_DIR/EMPTY"  # a count from an earlier run never stands
{py} "$here/{HELPER}" before || exit $?
if [ -f "$QUEUE_DIR/EMPTY" ]; then echo "[queue] $QUEUE_NAME: nothing left, no run"; exit 0; fi
bash "$here/{JOB_RUN}"
rc=$?
{py} "$here/{HELPER}" after || echo "[queue] the recount failed; the next chunk counts again"
exit $rc
"""


def helper_files() -> dict[str, bytes]:
    """The host side (`vibes_queue.py`) and the one Drive module beside it (its mount wait)."""
    return {
        HELPER: Path(queue_host.__file__).read_bytes(),
        "vibes_drive.py": Path(drive.__file__).read_bytes(),
    }


def stage_commands(remote: str) -> list[tuple[str, bytes]]:
    """(command, bytes) pairs that put the helper and the wrapper in the run folder."""
    q = shlex.quote
    out = [(f"cat > {q(f'{remote}/{n}')}", body) for n, body in helper_files().items()]
    return [*out, (f"cat > {q(f'{remote}/run.sh')}", wrapper().encode())]
