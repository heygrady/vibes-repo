"""The queue loop (`vibes-scheduler queue run`): a queue job driven from the Mac to its end
(docs/scheduler.md#queue-jobs). The world it acts on is behind `Hooks` (`queue_live.Live`).

The loop is the scheduler's; what is left is the repo's (`queue.left`, run on the VM against the
product). One run name per queue (the spec's `name` with the `--set` values: the trust key
includes it), so the ladder runs once. Each step is `run --rerun --keep-session` in the next mode
the trust ladder still needs (smoke, burn-in), then full chunks. A step that is refused, fails,
loses its host, or ends green with nothing done is a failure; `max_failures` in a row stop the
loop. A count of nothing left ends it: the declared mirror is kept, the Colab session stopped.
Safe to restart: the state file holds the counters, and a running chunk is reattached.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Protocol

from vibes_store import drive

from .log import say
from .queue_spec import QueueSpec

RETRY_S = 120
OK_EXITS = (0, 124)  # 124: the driver's time bound; finished items are receipts in the product


@dataclass
class Step:
    """One run as the loop sees it: its exit and the VM's counts (None: not counted)."""

    mode: str
    code: int
    before: int | None = None
    after: int | None = None
    items: int | None = None
    why: str | None = None  # refused, host lost, no progress

    @property
    def left(self) -> int | None:
        return self.after if self.after is not None else self.before


@dataclass
class QueueState:
    """`<state>/queue-<name>.json`: what survives a restart of the loop."""

    name: str
    phase: str = "new"  # ladder, chunks, done, stopped
    failures: int = 0
    steps: int = 0
    left: int | None = None
    items: int | None = None
    counted_at: str | None = None
    last: dict[str, Any] = field(default_factory=dict)
    mirror: str | None = None
    stopped: str | None = None
    pid: int | None = None

    @staticmethod
    def path(state: Path, name: str) -> Path:
        return state / f"queue-{name}.json"

    @classmethod
    def load(cls, state: Path, name: str) -> QueueState:
        p = cls.path(state, name)
        if not p.is_file():
            return cls(name)
        raw = json.loads(p.read_text())
        return cls(**{k: v for k, v in raw.items() if k in cls.__dataclass_fields__})

    def save(self, state: Path) -> None:
        state.mkdir(parents=True, exist_ok=True)
        p = self.path(state, self.name)
        tmp = p.with_name(p.name + f".tmp-{os.getpid()}")
        tmp.write_text(json.dumps(asdict(self), indent=2) + "\n")
        os.replace(tmp, p)


class Hooks(Protocol):
    """What the loop does to the world; `Live` is the real one, tests stub it."""

    def rungs(self) -> list[str]: ...
    def step(self, mode: str) -> Step: ...
    def mirror(self) -> str | None: ...
    def stop_session(self) -> None: ...
    def sleep(self, seconds: float) -> None: ...


def judge(step: Step) -> str | None:
    """Why a step counts as a failure, or None."""
    if step.why:
        return step.why
    if step.code not in OK_EXITS:
        return f"exit {step.code}"
    if step.mode == "full" and step.before and step.after is not None and step.after >= step.before:
        return f"no progress ({step.before} left before, {step.after} after)"
    return None


def drive_queue(q: QueueSpec, st: QueueState, h: Hooks, state_dir: Path) -> int:
    """The loop: 0 when the queue is done, 1 after max_failures in a row, 130 detached."""
    while True:
        if st.failures >= q.max_failures:
            st.phase, st.stopped = "stopped", f"{st.failures} failures in a row"
            st.save(state_dir)
            say(f"queue {st.name}: stopped after {st.failures} failures in a row")
            h.stop_session()
            return 1
        rungs = h.rungs()
        mode = rungs[0] if rungs else "full"
        st.phase = "ladder" if rungs else "chunks"
        st.save(state_dir)
        say(f"queue {st.name}: {mode} step ({st.left if st.left is not None else '?'} left)")
        step = h.step(mode)
        if step.code == 130:
            say(f"queue {st.name}: detached; the run keeps going. Rerun `queue run` to reattach")
            return 130
        st.steps += 1
        if step.left is not None:
            st.left, st.items, st.counted_at = step.left, step.items, time.strftime("%FT%T%z")
        why = judge(step)
        st.failures = st.failures + 1 if why else 0
        st.last = {**asdict(step), "at": time.strftime("%FT%T%z"), "failure": why}
        if why:
            say(f"queue {st.name}: {mode} step failed ({st.failures} in a row): {why}")
        if step.left is not None or not why:  # the run counted, so the product may have moved
            st.mirror = h.mirror()
        st.save(state_dir)
        if step.left == 0:
            st.phase = "done"
            st.save(state_dir)
            say(f"queue {st.name} is done: nothing left of {step.items}")
            h.stop_session()
            return 0
        if why:
            h.sleep(RETRY_S)


def mirror_once(vol: drive.DriveVolume, target: Path) -> str:
    """Parity, then copy when out of step, then parity again: one line. A mirror never deletes:
    files only in the target are counted and kept."""
    try:
        if target.is_dir():
            p = vol.parity(target)
            if not (p.only_drive or p.size_differs):
                return f"{target}: in step ({len(p.only_local)} only local)"
        target.mkdir(parents=True, exist_ok=True)
        vol.copy_out("", target)
        p = vol.parity(target)
    except (drive.DriveError, OSError) as e:
        return f"{target}: mirror failed: {e}"
    if p.only_drive or p.size_differs:
        return f"{target}: still out of step after the copy: {'; '.join(p.lines()[:3])}"
    return f"{target}: copied ({len(p.only_local)} only local)"
