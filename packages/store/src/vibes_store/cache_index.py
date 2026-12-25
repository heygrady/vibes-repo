"""The list of what Drive holds (docs/cache.md), kept beside the cache so that `missing` can say,
with no network, that a folder here is only part of the one on Drive.

Without it a folder that a program made by writing one file into it, before any fetch, lists
short and nothing says so. `refresh` rewrites the list; the nightly `file --unfiled` does too."""

from __future__ import annotations

import os
from bisect import bisect_left

from vibes_store.cache_base import (
    FILING,
    LOCAL,
    PACK_INDEX,
    RECORD_META,
    Cache,
    CacheError,
    ancestors,
    within,
)

NAME = "drive-files.txt"
_read: dict[str, tuple[int, list[str]]] = {}  # path of the list -> (its mtime, its lines)


def refresh(cache: Cache) -> int:
    """List Drive and keep it; how many files and packs it named."""
    keys: set[str] = set()
    homes = cache.spec.elsewhere
    for entry in cache.drive.ls("", recursive=True, files_only=True):
        folder, _, name = entry.path.rpartition("/")
        if name in (RECORD_META, FILING) or name.startswith("_pack-"):
            continue
        # A pack stands for its folder: `<folder>/`, whose files only its own index knows.
        there = f"{folder}/" if name == PACK_INDEX else entry.path
        keys.add(there)
        keys.update(base + there[len(home) :] for base, home in homes if within(there, home))
    if not keys:
        raise CacheError(f"{cache.drive.root} lists as empty: the old list is kept")
    cache.state_dir.mkdir(parents=True, exist_ok=True)
    tmp = cache.state_dir / f"{NAME}.{os.getpid()}"
    tmp.write_text("".join(f"{k}\n" for k in sorted(keys)))
    os.replace(tmp, cache.state_dir / NAME)
    return len(keys)


def _lines(cache: Cache) -> list[str]:
    path = cache.state_dir / NAME
    try:
        stamp = path.stat().st_mtime_ns
    except FileNotFoundError:
        return []
    held = _read.get(str(path))
    if held is None or held[0] != stamp:
        held = _read[str(path)] = (stamp, path.read_text().splitlines())
    return held[1]


def lacks(cache: Cache, key: str, entries: dict[str, object]) -> bool:
    """Whether Drive holds something under the folder `key` that is not here. False when no list
    was ever made, and for a `.local/...` folder, whose own copy is the one that counts."""
    lines = _lines(cache)
    if not lines or within(key, LOCAL):
        return False
    if any(_at(lines, f"{a}/") for a in ancestors(key)):
        return True  # inside a pack, and no fetched or filed unit covers it
    start = bisect_left(lines, f"{key}/")
    for i in range(start, len(lines)):
        if not lines[i].startswith(f"{key}/"):
            return False
        name = lines[i].rstrip("/")
        if name != lines[i]:  # a pack: here only as a unit, or inside one
            if not any(k in entries for k in (name, *ancestors(name))):
                return True
        elif not cache.local(name).exists():
            return True
    return False


def _at(lines: list[str], line: str) -> bool:
    i = bisect_left(lines, line)
    return i < len(lines) and lines[i] == line
