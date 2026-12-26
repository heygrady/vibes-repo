"""`evict <path>...`: remove what a person or a program is done with, now (docs/cache.md)."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path
from typing import Any

from vibes_store.cache_base import LOCAL, Cache, CacheError, join, within
from vibes_store.cache_evict import Evicted, Item, day, remove
from vibes_store.cache_fetch import covering
from vibes_store.cache_listed import Listed
from vibes_store.errors import StoreError

LIST_FROM = 10  # from this many units on, one listing of Drive is quicker than asking for each


def split(entry: dict[str, Any], over: str, key: str) -> dict[str, dict[str, Any]]:
    """The `entry` of the unit `over` as entries of their own: `key`, a path inside it, and for
    the rest the highest folder or file beside the way down to `key`."""
    out: dict[str, dict[str, Any]] = {}
    inside = key[len(over) + 1 :]
    for rel, recorded in entry["files"].items():
        top = inside
        if not within(rel, inside):
            parts = rel.split("/")
            tops = ("/".join(parts[:n]) for n in range(1, len(parts) + 1))
            top = next(t for t in tops if not within(inside, t))
        new = out.setdefault(join(over, top), {**entry, "files": {}, "packs": {}})
        new["files"][rel[len(top) + 1 :]] = recorded
    return out


def _units(cache: Cache, key: str, dry_run: bool) -> dict[str, dict[str, Any]]:
    """The entries at and under `key`; a larger one that holds it is split first."""
    with cache.state() as state:
        entries = state["entries"]
        over = covering(state, key)
        if over is not None and over != key:
            if within(key, LOCAL):
                raise CacheError(f"it is part of {over}: name that")
            entries = {**entries, **split(entries[over], over, key)}
            del entries[over]
            if not dry_run:
                state["entries"] = entries
        return {u: e for u, e in entries.items() if within(u, key)}


def drop(
    cache: Cache, paths: Sequence[str | Path], *, held: bool = False, dry_run: bool = False
) -> Evicted:
    """Remove `paths` from the cache, also when used lately: each file only when Drive has it with
    the same md5. What is open stays, and so does what is held (`fetch --until`), unless `held`."""
    out = Evicted()
    opened = cache.opened()
    if not opened:
        raise CacheError("cannot list the open files, so nothing is removed")
    found: dict[str, dict[str, Any]] = {}
    for key in dict.fromkeys(cache.key(p) for p in paths):
        try:
            units = _units(cache, key, dry_run)
        except CacheError as error:
            out.kept.append((key, str(error)))
            continue
        if not units:
            out.kept.append((key, "nothing here that was fetched or filed"))
        found.update(units)
    record = Listed(cache) if len(found) >= LIST_FROM else cache
    for unit, entry in found.items():
        path = cache.local(unit).resolve()
        until = entry.get("until", "")
        if until >= day(cache.now()) and not held:
            out.kept.append((unit, f"held until {until} (`--held` removes it too)"))
        elif f"{path}/" in opened or f"{path}\n" in opened:
            out.kept.append((unit, "a file in it is open"))
        else:
            try:
                with cache.unit(unit, wait=False):
                    freed, left = remove(cache, record, unit, entry, dry_run)
            except (StoreError, OSError) as error:
                out.kept.append((unit, f"cannot check it against Drive: {error}"))
                continue
            if left:
                out.kept.append((unit, f"{left} file(s) differ from Drive or are not there"))
            if freed or not left:
                out.removed.append(Item(unit, freed, entry["used"]))
    return out
