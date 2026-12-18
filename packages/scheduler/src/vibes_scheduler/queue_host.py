"""A queue job's host side, staged as `vibes_queue.py` in the run folder (docs/scheduler.md).

    python vibes_queue.py before   what is left: wait for the mount, ask the repo's `left` hook,
                                   write $QUEUE_DIR/left.txt and state.json; EMPTY when none is
    python vibes_queue.py after    count again after the run (state.json's `after`)

What is left is always computed from the product (`QUEUE_DONE`, the receipts), never from host
state: a fresh VM, a restarted chunk or a cleared run folder all see the same answer.

The environment (`job.env`, written by the launcher): `QUEUE_NAME`, `QUEUE_ITEMS` (the queue
file, one item per line), `QUEUE_DONE` (the product), `QUEUE_LEFT_HOOK` (`module:function`,
called as `function(items: Path, done: Path) -> Iterable[str]`, or a shell command run with
`QUEUE_ITEMS` and `QUEUE_DONE` set, printing one item per line), `QUEUE_DIR`, `QUEUE_LEFT`
(the list this writes), and when the paths are on a Drive mount `QUEUE_MOUNT` and
`QUEUE_MOUNT_WAIT_S`. Stdlib only, Python 3.10 or later: it runs under the job's interpreter
(`queue.python`) so a `module:function` hook imports the job's own code.
"""

from __future__ import annotations

import importlib
import json
import os
import subprocess
import sys
import time
from collections.abc import Callable, Iterable
from pathlib import Path

WAIT_PHRASE = "waiting for Drive mount"  # football-scans' old driver and the Mac loop grep it


def say(msg: str) -> None:
    print(f"[queue] {msg}", flush=True)


def wait_for_mount(path: str, timeout: float, sleep: Callable[[float], None] = time.sleep) -> bool:
    """`vibes_store.drive.wait_for_mount` when staged beside (`vibes_drive.py`), else the same
    loop here: the phrase is what matters to the Mac."""
    wait: Callable[..., bool] | None = None
    for module in ("vibes_drive", "vibes_store.drive"):
        try:
            wait = importlib.import_module(module).wait_for_mount
            break
        except ImportError:
            continue
    if wait is not None:
        return bool(wait(path, timeout, say=say, sleep=sleep))
    waited = 0.0
    while not Path(path).is_dir():
        if waited >= timeout:
            say(f"Drive is not mounted at {path} after {int(timeout)}s")
            return False
        if waited % 300 == 0:
            say(f"{WAIT_PHRASE} at {path} (up to {int(timeout)}s)")
        sleep(5)
        waited += 5
    return True


def items_in(path: Path) -> list[str]:
    return [line.strip() for line in path.read_text().splitlines() if line.strip()]


def left_items(hook: str, items: Path, done: Path, env: dict[str, str]) -> list[str]:
    """The repo's hook: `module:function` (one Python word each side, no spaces) is imported and
    called; anything else is a shell command whose stdout lines are the items left."""
    mod, sep, fn = hook.partition(":")
    if sep and mod.replace(".", "").replace("_", "").isalnum() and fn.isidentifier():
        out: Iterable[str] = getattr(importlib.import_module(mod), fn)(items, done)
        return [str(x).strip() for x in out if str(x).strip()]
    run_env = {**env, "QUEUE_ITEMS": str(items), "QUEUE_DONE": str(done)}
    got = subprocess.run(
        ["bash", "-c", hook], capture_output=True, text=True, env=run_env, check=False
    )
    if got.returncode != 0:
        raise RuntimeError(f"left hook exited {got.returncode}: {got.stderr.strip()[-300:]}")
    return [line.strip() for line in got.stdout.splitlines() if line.strip()]


def _write(path: Path, text: str) -> None:
    tmp = path.with_name(f".{path.name}.tmp-{os.getpid()}")
    tmp.write_text(text)
    os.replace(tmp, path)


def count(phase: str, env: dict[str, str], sleep: Callable[[float], None] = time.sleep) -> int:
    """One count: 0 with items left (or after a recount), 3 when the hook or mount fails."""
    qdir = Path(env["QUEUE_DIR"])
    qdir.mkdir(parents=True, exist_ok=True)
    name = env.get("QUEUE_NAME", "queue")
    mount = env.get("QUEUE_MOUNT")
    if mount and not wait_for_mount(mount, float(env.get("QUEUE_MOUNT_WAIT_S") or 3600), sleep):
        return 3
    items, done = Path(env["QUEUE_ITEMS"]), Path(env["QUEUE_DONE"])
    if not items.is_file():
        say(f"{name}: the queue file {items} is missing")
        return 3
    try:
        total, left = len(items_in(items)), left_items(env["QUEUE_LEFT_HOOK"], items, done, env)
    except Exception as e:  # the repo's hook: say what it raised, never a bare traceback
        say(f"{name}: the left hook failed: {type(e).__name__}: {e}")
        return 3
    state_path = qdir / "state.json"
    state = json.loads(state_path.read_text()) if state_path.is_file() else {}
    if phase == "before":
        state = {"name": name, "items": total, "before": len(left)}
        _write(Path(env.get("QUEUE_LEFT") or qdir / "left.txt"), "".join(f"{x}\n" for x in left))
        (qdir / "EMPTY").unlink(missing_ok=True)
    state.update({phase: len(left), "items": total, f"{phase}_at": time.strftime("%FT%T%z")})
    _write(state_path, json.dumps(state, indent=2) + "\n")
    if left:
        say(f"{name}: {len(left)} of {total} left ({phase} the run)")
    else:
        say(f"{name} is done: nothing left of {total}")
        if phase == "before":
            (qdir / "EMPTY").write_text("")
    return 0


def main(argv: list[str]) -> int:
    if argv not in (["before"], ["after"]):
        print(__doc__, file=sys.stderr)
        return 2
    return count(argv[0], dict(os.environ))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
