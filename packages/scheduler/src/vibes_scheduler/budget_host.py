"""What a job may download to this machine, decided before a byte moves (docs/disk-budget.md).

Staged beside the job as `vibes_budget.py`. The Drive input cache holds one folder per input
(`<cache>/<folder>/<key>`): `files/` when whole, `need` (its size in bytes, written before the
download), `used` (touched by each run) and `runs` (which runs use it). Stdlib only.
"""

from __future__ import annotations

import fcntl
import json
import os
import shutil
import time
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

GIB = 2**30
ENDED = ("done", "failed")  # a run's status.json: it no longer reads its inputs
FILLING_S = 86400  # a download that began longer ago than this was abandoned


class TooBig(RuntimeError):
    """A download this machine should not take; the message is the whole story."""


@dataclass(frozen=True)
class Limits:
    """Bytes, or None for no limit."""

    floor: int  # what stays free on the disk
    budget: int | None  # the whole cache
    fetch: int | None  # one job's downloads, unless its spec names a larger size

    @classmethod
    def of(cls, env: Mapping[str, str]) -> Limits:
        def read(name: str) -> int | None:
            return int(float(env[name]) * GIB) if env.get(name) else None

        return cls(read("DISK_FLOOR_GIB") or 0, read("CACHE_BUDGET_GIB"), read("MAX_FETCH_GIB"))


def gib(size: float) -> str:
    return f"{size / GIB:.1f} GiB"


def _bytes(folder: Path) -> int:
    return sum(p.stat().st_size for p in folder.rglob("*") if p.is_file() and not p.is_symlink())


def _need(entry: Path) -> int:
    try:
        return int((entry / "need").read_text())
    except (OSError, ValueError):
        return 0


def _mtime(entry: Path) -> float:
    for name in ("used", "need", "lock"):
        if (entry / name).exists():
            return (entry / name).stat().st_mtime
    return entry.stat().st_mtime


def _runs(entry: Path) -> list[tuple[Path, Path]]:
    try:
        lines = (entry / "runs").read_text().splitlines()
    except OSError:
        return []
    return [(Path(s), Path(link)) for s, _, link in (x.partition("\t") for x in lines) if link]


def in_use(entry: Path, now: float) -> bool:
    """A run that has not ended reads it, or its download is under way. Doubt counts as use."""
    if not (entry / "files").is_dir():
        return now - _mtime(entry) < FILLING_S
    for state, _ in _runs(entry):
        if not state.is_dir():
            continue  # the run folder is gone
        try:
            if json.loads((state / "status.json").read_text()).get("state") not in ENDED:
                return True
        except (OSError, ValueError, AttributeError):
            return True
    return False


def drop(entry: Path) -> None:
    """Delete one cached input and the links ended runs still hold to it."""
    for _, link in _runs(entry):
        if link.is_symlink() and Path(os.readlink(link)).parent == entry:
            link.unlink()
    shutil.rmtree(entry, ignore_errors=True)


def _note(wanted: Mapping[Path, int], run: tuple[Path, Mapping[Path, Path]] | None) -> None:
    for entry in wanted if run else ():
        assert run is not None
        line = f"{run[0]}\t{run[1][entry]}\n"
        with (entry / "runs").open("a+") as f:
            f.seek(0)
            if line not in f.read():
                f.write(line)


def make_room(
    cache: Path,
    wanted: Mapping[Path, int],
    limits: Limits,
    asked: int | None = None,
    run: tuple[Path, Mapping[Path, Path]] | None = None,
    free: int | None = None,
    now: float | None = None,
) -> tuple[int, list[tuple[Path, int]]]:
    """Reserve `wanted` (input folder -> its size) or raise `TooBig`. Returns the bytes to
    download and the inputs dropped for them, least recently used first. `asked` is the size the
    job's spec names, which stands in for the host's limit on one job. `run` is the asking run's
    state folder and its link to each input: noted here, under the lock, so no other job drops an
    input between this decision and its use."""
    now = time.time() if now is None else now
    cache.mkdir(parents=True, exist_ok=True)
    with (cache / ".budget.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        new = {e: size for e, size in wanted.items() if not (e / "files").is_dir()}
        coming = sum(new.values())
        if not coming:
            _note(wanted, run)
            return 0, []
        biggest = max(new, key=lambda e: new[e])
        story = f"{gib(coming)} to download (largest: {biggest.parent.name}, {gib(new[biggest])})"
        allowed = asked if asked is not None else limits.fetch
        if allowed is not None and coming > allowed:
            limit = "the job's `drive.fetch_gib`" if asked is not None else "this host's limit"
            raise TooBig(
                f"{story}, over {limit} of {gib(allowed)} for one job. Nothing was downloaded. "
                "Read less, run it on a bigger host, or state the size on purpose: "
                f'"drive": {{"fetch_gib": {-(-coming // GIB)}}}'
            )
        others = [e for e in cache.glob("*/*") if e.is_dir() and e not in wanted]
        on_disk = {e: _bytes(e) for e in others}
        held = {e: on_disk[e] if (e / "files").is_dir() else max(on_disk[e], _need(e))
                for e in others}  # fmt: skip
        mine = sum(size for e, size in wanted.items() if e not in new)
        total = sum(held.values()) + mine + coming
        # what other downloads under way will still take
        pending = sum(held[e] - on_disk[e] for e in others)
        free = shutil.disk_usage(cache).free if free is None else free
        left = free - pending - coming + sum(_bytes(e) for e in new if e.is_dir())
        dropped: list[tuple[Path, int]] = []
        for e in sorted(others, key=_mtime):
            if left >= limits.floor and (limits.budget is None or total <= limits.budget):
                break
            if not in_use(e, now):
                dropped.append((e, held[e]))
                total -= held[e]
                left += held[e]  # what it holds, and what it would still have taken
        if limits.budget is not None and total > limits.budget:
            raise TooBig(
                f"{story}, which takes the input cache to {gib(total)}, over its budget of "
                f"{gib(limits.budget)}, and what is left there is in use. Nothing was downloaded "
                "or removed. Wait for the other jobs, read less, or run it on a bigger host"
            )
        if left < limits.floor:
            raise TooBig(
                f"{story}, which leaves {gib(max(left, 0))} free where {gib(limits.floor)} must "
                "stay free. Nothing was downloaded or removed"
            )
        for e, _ in dropped:
            drop(e)
        for e, size in new.items():
            e.mkdir(parents=True, exist_ok=True)
            (e / "need").write_text(f"{size}\n")
        _note(wanted, run)
        return coming, dropped
