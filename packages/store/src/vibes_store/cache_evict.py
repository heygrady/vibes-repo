"""`status` and `evict`: what the cache holds, and keeping it under its budget, least recently
used first. A file is removed only when Drive holds it with the same md5."""

from __future__ import annotations

import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from vibes_store.cache_base import (
    GIB,
    IGNORED,
    LOCAL,
    RECORD_META,
    STATE,
    Cache,
    CacheBusy,
    CacheError,
    ancestors,
    at,
    join,
    within,
)
from vibes_store.cache_fetch import read_record
from vibes_store.cache_listed import Listed
from vibes_store.cache_pack import drop_kept
from vibes_store.drive import _md5
from vibes_store.errors import StoreError

IN_USE_S = 12 * 60 * 60  # a unit used this recently may belong to a running job
SMALL = 8 * 2**20
HOLD_DAYS = 31  # a longer need is not a cache's: raise the budget, or fetch it again


@dataclass
class Item:
    key: str
    bytes: int
    used: float
    until: str = ""  # held until the end of this day (`fetch --until`)


@dataclass
class Status:
    items: list[Item]  # least recently used first
    bytes: int  # everything that counts against the budget
    only_here: int  # unfiled: files no fetch or file recorded ...
    only_here_bytes: int  # ... so they may be nowhere else
    budget: int
    changed: int = 0  # files that differ from what was filed: kept, never filed over it
    changed_bytes: int = 0
    excluded: int = 0  # never for Drive
    excluded_bytes: int = 0


@dataclass(frozen=True)
class Loose:
    bytes: int
    mtime_ns: int

    @property
    def mtime(self) -> float:
        return self.mtime_ns / 1e9


@dataclass
class Scan:
    """The files of the cache folder by what Drive knows of them."""

    unfiled: dict[str, Loose] = field(default_factory=dict)
    changed: dict[str, int] = field(default_factory=dict)  # key -> bytes
    changed_loose: int = 0  # bytes of the changed ones that no entry counts
    excluded: dict[str, int] = field(default_factory=dict)
    tracked: set[str] = field(default_factory=set)  # files an entry or a known difference holds


def scan(cache: Cache, state: dict[str, Any]) -> Scan:
    out = Scan()
    known = {}
    for unit, entry in state["entries"].items():
        for rel, recorded in entry["files"].items():
            known[join(unit, rel)] = recorded
    out.tracked.update(known)
    for folder, dirs, names in os.walk(cache.dir):
        if Path(folder) == cache.dir:
            dirs[:] = [d for d in dirs if d != STATE]
        for name in names:
            path = Path(folder) / name
            if name in IGNORED or path.is_symlink():
                continue
            key = path.relative_to(cache.dir).as_posix()
            stat = path.stat()
            if key in known:
                size, md5, mtime = known[key]
                if (size, mtime) != (stat.st_size, stat.st_mtime_ns) and _md5(path) != md5:
                    out.changed[key] = stat.st_size
            elif name == RECORD_META:
                continue
            elif cache.excluded(key):
                out.excluded[key] = stat.st_size
            elif state["differs"].get(key) == [stat.st_size, stat.st_mtime_ns]:
                out.changed[key] = stat.st_size
                out.changed_loose += stat.st_size
                out.tracked.add(key)
            else:
                out.unfiled[key] = Loose(stat.st_size, stat.st_mtime_ns)
    return out


def status(cache: Cache) -> Status:
    state = cache.load()
    items = []
    for key, entry in state["entries"].items():
        paths = [at(cache.local(key), rel) for rel in entry["files"]]
        size = sum(p.stat().st_size for p in paths if p.is_file())
        items.append(Item(key, size, entry["used"], entry.get("until", "")))
    found = scan(cache, state)
    items.sort(key=lambda i: i.used)
    loose_bytes = sum(v.bytes for v in found.unfiled.values())
    left_out = sum(found.excluded.values())
    total = sum(i.bytes for i in items) + loose_bytes + left_out + found.changed_loose
    return Status(
        items,
        total,
        len(found.unfiled),
        loose_bytes,
        int(cache.spec.budget_gib * GIB),
        len(found.changed),
        sum(found.changed.values()),
        len(found.excluded),
        left_out,
    )


@dataclass
class Evicted:
    removed: list[Item] = field(default_factory=list)
    kept: list[tuple[str, str]] = field(default_factory=list)  # (key, why)
    bytes: int = 0  # what the cache holds afterwards
    budget: int = 0


def day(at: float) -> str:
    return time.strftime("%Y-%m-%d", time.localtime(at))


def hold(cache: Cache, path: str | Path, until: str) -> None:
    """Keep the fetched or filed `path` from `evict` until the end of the day `until`."""
    latest = day(cache.now() + HOLD_DAYS * 86400)
    if not day(cache.now()) <= until <= latest:
        raise CacheError(f"--until {until}: a day from today to {latest}, as YYYY-MM-DD")
    key = cache.key(path)
    with cache.state() as state:
        units = [u for u in state["entries"] if within(u, key) or within(key, u)]
        if not units:
            raise CacheError(f"{cache.shown(key)} is not on Drive yet: `file` it first")
        for unit in units:
            state["entries"][unit]["until"] = until
        cache.save(state)


def evict(cache: Cache, *, dry_run: bool = False) -> Evicted:
    if not dry_run:
        drop_kept(cache)
    now = status(cache)
    out = Evicted(bytes=now.bytes, budget=now.budget)
    opened: str | None = None
    listed: Listed | None = None
    # Small ones last: they free next to nothing, and each is a stop for the reader it is gone for.
    for item in sorted(now.items, key=lambda i: (i.bytes < SMALL, i.used)):
        if out.bytes <= out.budget:
            break
        if item.until >= day(cache.now()):
            out.kept.append((item.key, f"held until {item.until}"))
            continue
        if cache.now() - item.used < IN_USE_S:
            out.kept.append((item.key, "used in the last 12 hours"))
            continue
        opened = cache.opened() if opened is None else opened
        if not opened:
            out.kept.append((item.key, "cannot list open files"))
            continue
        path = cache.local(item.key).resolve()
        if f"{path}/" in opened or f"{path}\n" in opened:
            out.kept.append((item.key, "a file in it is open"))
            continue
        try:
            listed = Listed(cache) if listed is None or listed.old() else listed
        except (StoreError, OSError) as error:  # nothing can be proven: remove no more
            out.kept.append((item.key, f"cannot list Drive: {error}"))
            break
        try:
            with cache.unit(item.key, wait=False):
                entry = cache.load()["entries"].get(item.key)
                if entry is None or entry["used"] != item.used:
                    out.kept.append((item.key, "used just now"))
                    continue
                freed, left = remove(cache, listed, item.key, entry, dry_run)
        except CacheBusy as busy:
            out.kept.append((item.key, str(busy)))
            continue
        except (StoreError, OSError) as error:
            out.kept.append((item.key, f"cannot check it against Drive: {error}"))
            continue
        if left:
            out.kept.append((item.key, f"{left} file(s) differ from Drive or are not there"))
        if freed or not left:
            out.removed.append(Item(item.key, freed, item.used))
            out.bytes -= freed
    return out


def remove(
    cache: Cache, listed: Listed | Cache, key: str, entry: dict[str, Any], dry_run: bool
) -> tuple[int, int]:
    """Remove `key`'s files that Drive has, its lock held: (bytes freed, files left)."""
    unit, record = read_record(listed, key)
    inside = key[len(unit) + 1 :]  # not "" when Drive holds `key` in the pack of a folder above
    gone, freed = [], 0
    for rel, (_, md5, _) in entry["files"].items():
        path = at(cache.local(key), rel)
        if not path.is_file():
            gone.append(rel)
        elif record.files.get(join(inside, rel), (0, ""))[1] == md5 and _md5(path) == md5:
            freed += path.stat().st_size
            gone.append(rel)
    left = len(entry["files"]) - len(gone)
    if dry_run:
        return freed, left
    with cache.state() as state:  # held over the deletes: a fetch beside this makes folders
        state["partial"] = sorted({*state["partial"], key})  # not whole from the first delete on
        cache.save(state)
        for rel in gone:
            at(cache.local(key), rel).unlink(missing_ok=True)
            del state["entries"][key]["files"][rel]
        if not left:
            del state["entries"][key]
            _prune(cache, key)
            if not cache.local(key).exists():  # `partial` is for folders that stay
                state["partial"].remove(key)
        if gone and not within(key, LOCAL):  # a folder that stays has lost a part: not whole
            kept = [a for a in ancestors(key) if cache.local(a).is_dir()]
            state["partial"] = sorted({*state["partial"], *kept})
    return freed, left


def _prune(cache: Cache, key: str) -> None:
    """Drop the folders an evicted unit leaves empty, their asset.json files with them."""
    root = cache.local(key)
    if root.is_dir():
        left = [p for p in root.rglob("*") if not p.is_dir()]
        if all(p.name == RECORD_META for p in left):
            for meta in left:
                meta.unlink()
        for folder in sorted((p for p in root.rglob("*") if p.is_dir()), reverse=True):
            _rmdir(folder)
        _rmdir(root)
    if not within(key, LOCAL):
        for folder in ancestors(key):
            _rmdir(cache.local(folder))


def _rmdir(path: Path) -> None:
    if path.is_dir() and not any(path.iterdir()):
        path.rmdir()
