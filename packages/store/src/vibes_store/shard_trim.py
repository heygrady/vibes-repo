"""A size limit for image shard caches: whole segments go, least recently used first.

A cache (`image_shards.ImageShardCache`) is a folder of segments. `plan_trim` says which segments
must go for one or more caches to fit a limit together, from file sizes and times alone, so it needs
no index in memory and can look at a cache nobody has opened. `apply_trim` deletes them.

**Last use** is the newest time on the segment folder or a file in it. The cache stamps the folder
when it first reads a segment and at most every ten minutes after (`touch`), because a file's access
time is unreliable on hosts (`relatime`). The storage doctor's `prune_plan` reads the same times, so
both name the same segments first.

**Killed halfway** is safe: a segment is renamed to a `.trim-` name, which no cache reads, and then
deleted. The next trim deletes what a killed one left.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import time
from collections.abc import Collection, Iterable
from dataclasses import dataclass
from pathlib import Path

SEGMENTS_DIR = "segments"
TRIM_PREFIX = ".trim-"
STALE_TMP_SECONDS = 24 * 3600  # a segment is one buffer: no write of one takes a day
TOUCH_SECONDS = 600
_UNITS = {"mb": 1e6, "gb": 1e9, "tb": 1e12, "mib": 2**20, "gib": 2**30, "tib": 2**40}


@dataclass(frozen=True)
class TrimSegment:
    """One segment folder: its size and when it was last written or read."""

    path: Path
    bytes: int
    last_used: float


@dataclass(frozen=True)
class TrimPlan:
    """What a trim drops. `after` is over `limit` only when the rest is in use."""

    limit: int
    before: int
    drop: tuple[TrimSegment, ...]
    leftovers: tuple[TrimSegment, ...]  # half-deleted or half-written folders of a killed run

    @property
    def after(self) -> int:
        return self.before - sum(s.bytes for s in (*self.drop, *self.leftovers))


def record_budget(folder: Path) -> int | None:
    """The budget, in bytes, of the nearest `asset.json` at `folder` or above it: `budget_gib`, else
    `budget` ("10 GiB"), as the storage doctor reads it. None: the record names no budget, or there
    is no record. A budget that is not a size raises ValueError."""
    for parent in (folder, *folder.parents):
        record = parent / "asset.json"
        if not record.is_file():
            continue
        raw = json.loads(record.read_text())
        if isinstance(raw.get("budget_gib"), int | float):
            return int(raw["budget_gib"] * 2**30)
        if not raw.get("budget"):
            return None
        m = re.fullmatch(
            r"(\d+(?:\.\d+)?)\s*(mb|gb|tb|mib|gib|tib)", str(raw["budget"]).strip(), re.I
        )
        if m is None:
            raise ValueError(f'{record}: budget "{raw["budget"]}" is not a size like "10 GiB"')
        return int(float(m[1]) * _UNITS[m[2].lower()])
    return None


def touch(segment: Path) -> None:
    """Stamp a segment as used now. A cache on a read-only disk still reads."""
    try:
        os.utime(segment)
    except OSError:
        pass


def _measure(folder: Path) -> TrimSegment | None:
    """A segment's size and last use; None when another process removed it meanwhile."""
    try:
        newest, size = folder.stat().st_mtime, 0
        with os.scandir(folder) as entries:
            for entry in entries:
                st = entry.stat(follow_symlinks=False)
                newest, size = max(newest, st.st_mtime), size + st.st_size
    except OSError:
        return None
    return TrimSegment(folder, size, newest)


def plan_trim(roots: Iterable[Path], max_bytes: int, in_use: Collection[Path] = ()) -> TrimPlan:
    """What to drop so the caches at `roots` fit `max_bytes` together. Segments `in_use` stay."""
    if max_bytes < 0:
        raise ValueError("max_bytes must not be negative")
    keep, whole, leftovers, total = set(in_use), [], [], 0
    stale = time.time() - STALE_TMP_SECONDS
    for root in roots:
        folder = root / SEGMENTS_DIR
        if not folder.is_dir():
            continue
        for path in folder.iterdir():
            if path.is_symlink() or not path.is_dir() or (seg := _measure(path)) is None:
                continue
            total += seg.bytes
            if not path.name.startswith("."):
                whole.append(seg)
            elif path.name.startswith(TRIM_PREFIX) or seg.last_used < stale:
                leftovers.append(seg)
    left = total - sum(s.bytes for s in leftovers)
    drop = []
    for seg in sorted(whole, key=lambda s: (s.last_used, s.path.name)):
        if left <= max_bytes:
            break
        if seg.path not in keep:
            drop.append(seg)
            left -= seg.bytes
    return TrimPlan(max_bytes, total, tuple(drop), tuple(leftovers))


def apply_trim(plan: TrimPlan) -> None:
    """Delete what `plan` names, one segment at a time."""
    for seg in plan.leftovers:
        shutil.rmtree(seg.path, ignore_errors=True)
    for seg in plan.drop:
        gone = seg.path.with_name(f"{TRIM_PREFIX}{seg.path.name}")
        try:
            seg.path.rename(gone)
        except FileNotFoundError:
            continue  # another process trimmed it first
        shutil.rmtree(gone)
