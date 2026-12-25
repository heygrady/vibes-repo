"""`status` and `evict`: what the cache holds, and keeping it under its budget, least recently
used first. A file is removed only when Drive holds it with the same md5."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from vibes_store.cache_base import GIB, LOCAL, RECORD_META, STATE, Cache, ancestors, at, within
from vibes_store.cache_fetch import read_record
from vibes_store.drive import _md5
from vibes_store.errors import StoreError

IN_USE_S = 12 * 60 * 60  # a unit used this recently may belong to a running job


@dataclass
class Item:
    key: str
    bytes: int
    used: float


@dataclass
class Status:
    items: list[Item]  # least recently used first
    bytes: int  # everything that counts against the budget
    only_here: int  # files in the cache folder that no fetch or file recorded ...
    only_here_bytes: int  # ... so they may be nowhere else
    budget: int


@dataclass
class Evicted:
    removed: list[Item] = field(default_factory=list)
    kept: list[tuple[str, str]] = field(default_factory=list)  # (key, why)
    bytes: int = 0  # what the cache holds afterwards
    budget: int = 0


def status(cache: Cache) -> Status:
    state = cache.load()
    items, known = [], set()
    for key, entry in state["entries"].items():
        paths = [at(cache.local(key), rel) for rel in entry["files"]]
        known.update(paths)
        size = sum(p.stat().st_size for p in paths if p.is_file())
        items.append(Item(key, size, entry["used"]))
    loose, loose_bytes = 0, 0
    if cache.dir.is_dir():
        for path in cache.dir.rglob("*"):
            if path.relative_to(cache.dir).parts[0] == STATE:
                continue
            if path.name in (RECORD_META, ".DS_Store") or path in known:
                continue
            if path.is_file() and not path.is_symlink():
                loose += 1
                loose_bytes += path.stat().st_size
    items.sort(key=lambda i: i.used)
    total = sum(i.bytes for i in items) + loose_bytes
    return Status(items, total, loose, loose_bytes, int(cache.spec.budget_gib * GIB))


def evict(cache: Cache, *, dry_run: bool = False) -> Evicted:
    with cache.locked():
        now = status(cache)
        out = Evicted(bytes=now.bytes, budget=now.budget)
        opened: str | None = None
        for item in now.items:
            if out.bytes <= out.budget:
                break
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
                freed, left = _remove(cache, item.key, dry_run)
            except (StoreError, OSError) as error:
                out.kept.append((item.key, f"cannot check it against Drive: {error}"))
                continue
            if left:
                out.kept.append((item.key, f"{left} file(s) differ from Drive or are not there"))
            if freed or not left:
                out.removed.append(Item(item.key, freed, item.used))
                out.bytes -= freed
        return out


def _remove(cache: Cache, key: str, dry_run: bool) -> tuple[int, int]:
    """Remove `key`'s files that Drive has: (bytes freed, files left)."""
    state = cache.load()
    entry: dict[str, Any] = state["entries"][key]
    unit, record = read_record(cache, key)
    if unit != key:
        return 0, len(entry["files"])
    gone, freed = [], 0
    for rel, (_, md5, _) in entry["files"].items():
        path = at(cache.local(key), rel)
        if not path.is_file():
            gone.append(rel)
        elif record.files.get(rel, (0, ""))[1] == md5 and _md5(path) == md5:
            freed += path.stat().st_size
            gone.append(rel)
    left = len(entry["files"]) - len(gone)
    if dry_run:
        return freed, left
    state["partial"] = sorted({*state["partial"], key})  # not whole from the first delete on
    cache.save(state)
    for rel in gone:
        at(cache.local(key), rel).unlink(missing_ok=True)
        del entry["files"][rel]
    if not left:
        del state["entries"][key]
        _prune(cache, key)
    cache.save(state)
    return freed, left


def _prune(cache: Cache, key: str) -> None:
    """Drop the folders an evicted unit leaves empty, its asset.json with them."""
    root = cache.local(key)
    if root.is_dir():
        meta = root / RECORD_META
        if all(p == meta or p.is_dir() for p in root.rglob("*")):
            meta.unlink(missing_ok=True)
        for folder in sorted((p for p in root.rglob("*") if p.is_dir()), reverse=True):
            _rmdir(folder)
        _rmdir(root)
    if not within(key, LOCAL):
        for folder in ancestors(key):
            _rmdir(cache.local(folder))


def _rmdir(path: Path) -> None:
    if path.is_dir() and not any(path.iterdir()):
        path.rmdir()
