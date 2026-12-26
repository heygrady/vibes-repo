"""`fetch`: one file or folder from the Drive record into the cache (docs/cache.md), and
`missing`, the line a reader prints when a path is not here."""

from __future__ import annotations

import fcntl
import json
import os
import shlex
import shutil
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from vibes_store.cache_base import (
    ARCHIVE,
    FILING,
    GIB,
    LOCAL,
    PACK_INDEX,
    RECORD_META,
    Cache,
    CacheError,
    Files,
    ancestors,
    at,
    join,
    within,
)
from vibes_store.cache_index import lacks
from vibes_store.cache_listed import Listed
from vibes_store.cache_pack import read_index, unpack
from vibes_store.drive import _md5


@dataclass
class Record:
    """What Drive holds for a unit: the files a reader should see, and where they come from."""

    is_dir: bool
    files: Files = field(default_factory=dict)
    loose: set[str] = field(default_factory=set)  # those stored as themselves
    packs: dict[str, tuple[str, str, int, Files]] = field(default_factory=dict)  # by folder
    meta: bool = False  # it has an asset.json at its top


def covering(state: dict[str, Any], key: str) -> str | None:
    return next((k for k in [key, *ancestors(key)] if k in state["entries"]), None)


def missing(cache: Cache, path: str | Path) -> str | None:
    """None when `path` is here whole; else one line: what is missing and the command for it.
    Reads no network. A path that is here through a fetch is marked as used."""
    key = cache.key(path)
    seen, state = cache.seen(key), cache.load()
    unit = covering(state, key)
    partial = (
        key in state["partial"] and unit is None and seen.resolve() == cache.local(key).resolve()
    )
    if unit is None and not partial and seen.is_dir():  # made here, or fetched before the cache
        partial = seen.resolve() == cache.local(key).resolve() and lacks(
            cache, key, state["entries"]
        )
    if seen.exists() and not partial:
        if unit is not None:
            _touch(cache, unit)
        return None
    shown = cache.shown(key)
    return (
        f"{shown} is not on this machine (its record is on Google Drive): run "
        f"`uv run python -m vibes_store.cache fetch {shlex.quote(shown)}`"
    )


def _touch(cache: Cache, unit: str) -> None:
    """Record a use; skipped at a moment when another command changes the state."""
    with (cache.state_dir / "lock").open("a") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        state = cache.load()
        if unit in state["entries"]:
            state["entries"][unit]["used"] = cache.now()
            cache.save(state)


def pack_over(cache: Cache | Listed, key: str) -> str | None:
    """The outermost folder above `key` whose pack holds `key` or files under it."""
    for folder in reversed(ancestors(key)):
        if cache.stat(f"{folder}/{PACK_INDEX}") is None:
            continue
        files = read_index(cache.read(f"{folder}/{PACK_INDEX}"))[3]
        if any(within(rel, key[len(folder) + 1 :]) for rel in files):
            return folder
    return None


def read_record(cache: Cache | Listed, unit: str) -> tuple[str, Record]:
    """The record holding `unit`: itself, or the packed folder it is inside. Asked of Drive, or of
    one listing of it."""
    found: dict[str, Any] | None = cache.stat(unit)
    # A folder that exists beside a pack holding some of it has only the later additions.
    if (found is None or found.get("IsDir")) and (over := pack_over(cache, unit)):
        unit, found = over, dict[str, Any](IsDir=True)
    if found is None:
        packed = next((a for a in ancestors(unit) if cache.stat(f"{a}/{PACK_INDEX}")), None)
        if packed is None:
            raise CacheError(f"nothing at {cache.spec_of(unit)}: it was never filed")
        unit, found = packed, dict[str, Any](IsDir=True)
    if not found.get("IsDir"):
        md5 = (found.get("Hashes") or {}).get("md5")
        if not md5:
            raise CacheError(f"{cache.spec_of(unit)} has no md5: not a data file")
        return unit, Record(False, {"": (int(found["Size"]), md5)}, {""})
    listed = cache.listing(unit)
    if any(rel.rsplit("/", 1)[-1] == FILING for rel in listed):
        raise CacheError(
            f"{cache.spec_of(unit)} was not finished being filed: run `file` on it again"
        )
    record = Record(True, meta=RECORD_META in listed)
    for index in [r for r in listed if r.rsplit("/", 1)[-1] == PACK_INDEX]:
        folder = index.removesuffix(PACK_INDEX).rstrip("/")
        name, md5, size, files = read_index(cache.read(f"{unit}/{index}"))
        record.packs[folder] = (name, md5, size, files)
        record.files.update({join(folder, rel): value for rel, value in files.items()})
    for rel, value in listed.items():
        if not rel.rsplit("/", 1)[-1].startswith("_pack") and rel != RECORD_META:
            record.files[rel] = value
            record.loose.add(rel)
    return unit, record


def fetch(cache: Cache, path: str | Path) -> Path:
    """Bring `path` (a file or folder) from Drive; the path a reader opens. Checked by md5, safe
    to interrupt and to run twice. A local file that was changed is never overwritten."""
    key = cache.key(path)
    while (unit := _fetch_unit(cache, key)) is None:
        pass
    if unit != key and not cache.local(key).exists():
        raise CacheError(f"{cache.spec_of(unit)} holds no {key[len(unit) + 1 :]}")
    if not within(key, LOCAL) and (cache.repo / ARCHIVE).resolve() != cache.dir.resolve():
        cache.say(f"note: .archive does not point at {cache.spec.dir} yet, so readers miss this")
    return cache.seen(key)


def _fetch_unit(cache: Cache, key: str) -> str | None:
    """Fetch the unit that holds `key`; None when it became another one while this waited."""
    before = covering(cache.load(), key)
    unit, record = read_record(cache, before or key)
    with cache.unit(unit) as waited:
        state = cache.load()
        if waited or covering(state, key) != before:  # another command changed what is here
            again, record = read_record(cache, covering(state, key) or key)
            if again != unit:
                return None
        known = state["entries"].get(unit, {}).get("files", {})
        need, own = _needed(cache, unit, record, known, asked=key[len(unit) + 1 :])
        if need:
            _download(cache, unit, record, need)
        _record_entry(cache, unit, record, own)
    return unit


def _needed(
    cache: Cache, unit: str, record: Record, known: dict[str, Any], asked: str
) -> tuple[list[str], set[str]]:
    """The files to download, and those that differ here and stay as they are. A changed file
    stops the fetch only when it is in `asked` (the path in the unit that was asked for; "" is
    the unit itself). An asset.json is about its folder: filing writes Drive's own."""
    need, changed, own = [], [], set[str]()
    for rel, (_, md5) in record.files.items():
        path = at(cache.local(unit), rel)
        if not path.exists():
            need.append(rel)
            continue
        size, was, mtime = known.get(rel, (None, None, None))
        stat = path.stat()
        untouched = (size, mtime) == (stat.st_size, stat.st_mtime_ns)
        if (untouched and was == md5) or _md5(path) == md5:
            continue
        if untouched:  # Drive has a newer one
            need.append(rel)
        elif rel.rsplit("/", 1)[-1] == RECORD_META:
            own.add(rel)
        else:
            changed.append(rel)
    stop = [r for r in changed if not asked or within(r, asked)]
    names = ", ".join(str(at(cache.local(unit), r)) for r in (stop or changed)[:5])
    if stop:
        raise CacheError(
            f"{len(stop)} local file(s) differ from Drive and are left alone: {names}. "
            "Move them away, or file them at a new path"
        )
    if changed:
        cache.say(f"note: {len(changed)} local file(s) differ from Drive and stay: {names}")
    return need, own | set(changed)


def _download(cache: Cache, unit: str, record: Record, need: list[str]) -> None:
    wanted = set(need)
    loose = sorted(wanted & record.loose)
    packs = {
        folder: pack
        for folder, pack in record.packs.items()
        if any(join(folder, r) in wanted for r in pack[3])
    }
    bytes_needed = sum(record.files[r][0] for r in need) + sum(p[2] for p in packs.values())
    with cache.scratch() as tmp:
        free = shutil.disk_usage(tmp).free - cache.reserve(tmp, bytes_needed)
        if free - bytes_needed < cache.spec.keep_free_gib * GIB:
            raise CacheError(
                f"{cache.shown(unit)} needs {bytes_needed / GIB:.1f} GiB and {free / GIB:.1f} GiB "
                f"is free; {cache.spec.keep_free_gib:g} GiB stays free. Run `evict` or free space"
            )
        got = tmp / "unit"
        if loose and not record.is_dir:
            cache.rclone("copyto", cache.spec_of(unit), str(got))
        elif loose:
            names = tmp / "names"
            names.write_text("".join(f"{r}\n" for r in loose))
            cache.rclone("copy", "--files-from-raw", str(names), cache.spec_of(unit), str(got))
        for folder, (name, md5, _, files) in packs.items():
            archive = tmp / name
            cache.rclone("copyto", cache.spec_of(f"{unit}/{join(folder, name)}"), str(archive))
            if _md5(archive) != md5:
                raise CacheError(f"{name} did not arrive whole: run the fetch again")
            inside = {r: v for r, v in files.items() if join(folder, r) in wanted}
            unpack(archive, tmp / "open", inside, cache.tar)
            for rel in inside:
                target = got / join(folder, rel)
                target.parent.mkdir(parents=True, exist_ok=True)
                os.replace(tmp / "open" / rel, target)
        for rel in need:
            if not at(got, rel).is_file() or _md5(at(got, rel)) != record.files[rel][1]:
                raise CacheError(f"{rel or unit} did not arrive whole: run the fetch again")
        _commit(cache, unit, got, need)


def _commit(cache: Cache, unit: str, got: Path, need: list[str]) -> None:
    """Put the checked files in place. A new folder appears whole, by one rename; a merge into
    one that exists is marked not whole until it ends."""
    dest = cache.local(unit)
    above = [] if within(unit, LOCAL) else ancestors(unit)
    with cache.state() as state:  # held over the moves: `evict` drops empty folders
        stubs = [a for a in above if not cache.local(a).exists()]
        merge = dest.is_dir()
        state["partial"] = sorted({*state["partial"], *stubs, *([unit] if merge else [])})
        cache.save(state)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if merge:
            for rel in need:
                at(dest, rel).parent.mkdir(parents=True, exist_ok=True)
                os.replace(at(got, rel), at(dest, rel))
        else:
            os.replace(got, dest)


def _record_entry(cache: Cache, unit: str, record: Record, own: set[str]) -> None:
    """Enter the unit's files, except its `own`: those are not what Drive has."""
    files = {}
    for rel, (_, md5) in record.files.items():
        if rel in own:
            continue
        stat = at(cache.local(unit), rel).stat()
        files[rel] = [stat.st_size, md5, stat.st_mtime_ns]
    meta = cache.local(unit) / RECORD_META
    if record.is_dir and not meta.exists():
        if within(unit, LOCAL):
            body = {
                "designation": "cache",
                "record": f"gdrive:{cache.spec.drive.split(':', 1)[1]}/{unit}",
                "rebuild": f"uv run python -m vibes_store.cache fetch {shlex.quote(unit)}",
            }
            meta.write_text(json.dumps(body, indent=2) + "\n")
        elif record.meta:
            cache.rclone("copyto", cache.spec_of(f"{unit}/{RECORD_META}"), str(meta))
    with cache.state() as state:
        enter(cache, state, unit, files, {f: [p[0], p[1]] for f, p in record.packs.items()})


def enter(
    cache: Cache, state: dict[str, Any], unit: str, files: dict[str, Any], packs: dict[str, Any]
) -> None:
    """Write `unit`'s entry, which takes in any entry inside it."""
    state["entries"] = {k: v for k, v in state["entries"].items() if not within(k, unit)}
    state["entries"][unit] = {"files": files, "packs": packs, "used": cache.now()}
    state["partial"] = [k for k in state["partial"] if not within(k, unit)]
