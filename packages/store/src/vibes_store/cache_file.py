"""`file`: copy a finished local folder to the Drive record at the same path and check it there
(docs/cache.md). Nothing on Drive is ever replaced: what Drive lacks is added beside what it has."""

from __future__ import annotations

import datetime
import json
import shutil
from pathlib import Path
from typing import Any

from vibes_store.cache_base import (
    FILING,
    GIB,
    PACK_INDEX,
    RECORD_META,
    Cache,
    CacheError,
    Files,
    at,
    hash_tree,
    join,
)
from vibes_store.cache_fetch import covering, enter, pack_over, read_record
from vibes_store.cache_pack import index_bytes, pack, should_pack
from vibes_store.drive import _md5

CHUNK = ("--drive-chunk-size", "64M")
PACK_FREE_GIB = 5


def file(cache: Cache, path: str | Path, *, packed: bool | None = None) -> str:
    """File `path` (a finished file or folder) on Drive; its Drive path. Already there and the
    same is fine; a different file there is refused. `packed` forces the form of a new folder."""
    key = cache.key(path)
    source = cache.seen(key)
    if not source.exists():
        source = cache.local(key)
    if not source.exists():
        raise CacheError(f"{cache.shown(key)} does not exist")
    with cache.unit(key):
        file_unit(cache, key, source, packed)
    return cache.spec_of(key)


def file_unit(
    cache: Cache, key: str, source: Path, packed: bool | None = None, used: float | None = None
) -> Files:
    """`file` for one file or folder, its lock held; the files that are now on Drive."""
    if source.is_dir():
        files = files_of(cache, key, source)
        if not files:
            raise CacheError(f"{cache.shown(key)} holds no files to file")
        if bad := [r for r in files if r.rsplit("/", 1)[-1].startswith(("_pack", FILING))]:
            raise CacheError(f"{bad[0]}: names beginning `_pack` and `{FILING}` are reserved")
    elif cache.excluded(key):
        raise CacheError(f"{cache.shown(key)} is never for Drive (`cache.exclude`, or a ROM)")
    else:
        files = {"": (source.stat().st_size, _md5(source))}
    over = pack_over(cache, key)
    if over or (source.is_dir() and cache.stat(f"{key}/{PACK_INDEX}")):
        packs, more = {}, _add_to_packed(cache, over or key, key, source, files)
    elif source.is_dir():
        packs, more = _file_folder(cache, key, source, files, packed)
    else:
        packs, more = _file_one(cache, key, source, files[""][1]), False
    if source.resolve().is_relative_to(cache.dir.resolve()):
        record_filed(cache, key, source, files, packs=packs, whole=not more, used=used)
    return files


def record_filed(
    cache: Cache,
    key: str,
    source: Path,
    files: Files,
    *,
    packs: dict[str, Any] | None = None,
    whole: bool,
    mark: bool | None = None,
    used: float | None = None,
) -> None:
    """Filed from the cache folder, so it may be evicted now. `whole`: `key` is one entry; else
    each file is its own. `mark` (default: not `whole`): Drive holds more under `key` than is
    here, so the folder is not whole."""
    used = cache.now() if used is None else used
    stats = {r: [s, m, at(source, r).stat().st_mtime_ns] for r, (s, m) in files.items()}
    with cache.state() as state:
        for rel in stats:
            state["differs"].pop(join(key, rel), None)
        if whole and covering(state, key) in (None, key):
            if key in state["entries"]:
                stats = {**state["entries"][key]["files"], **stats}
            enter(cache, state, key, stats, packs or {})
            state["entries"][key]["used"] = used
            return
        for rel, stat in stats.items():
            one = join(key, rel)
            unit = covering(state, one)
            if unit is not None and unit != one:
                state["entries"][unit]["files"][one[len(unit) + 1 :]] = stat
            else:
                state["entries"][one] = {"files": {"": stat}, "packs": {}, "used": used}
        mark = not whole if mark is None else mark
        if mark and key and source.is_dir() and covering(state, key) is None:
            state["partial"] = sorted({*state["partial"], key})


def files_of(cache: Cache, key: str, source: Path, *, quiet: bool = False) -> Files:
    """What of the folder `source` goes to Drive: not its own record, not what is excluded."""
    found = hash_tree(source)
    found.pop(RECORD_META, None)
    files = {r: v for r, v in found.items() if not cache.excluded(join(key, r))}
    if len(files) < len(found) and not quiet:
        out = sorted(set(found) - set(files))
        size = sum(found[r][0] for r in out) / 2**20
        cache.say(f"left out, never for Drive: {len(out)} file(s), {size:.1f} MiB: "
                  f"{', '.join(join(key, r) for r in out[:5])}")  # fmt: skip
    return files


def upload(cache: Cache, key: str, source: Path, names: list[str]) -> None:
    """Add these files of the folder `source` to the Drive folder `key`, and check them there."""
    spec = cache.spec_of(key)
    # One mkdir before the parallel copy: parallel copies make two folders of one name.
    cache.mkdir(key)
    with cache.scratch() as tmp:
        listed = tmp / "names"
        listed.write_text("".join(f"{r}\n" for r in names))
        todo = ("--files-from-raw", str(listed), str(source), spec)
        cache.rclone("copy", "--immutable", *CHUNK, *todo)


def _add_to_packed(
    cache: Cache, base: str, key: str, source: Path, files: Files
) -> bool:  # fmt: skip
    """`key` is, or is inside, the packed folder `base`: add as loose files what the record
    lacks. True when the record holds more under `key` than is here."""
    _, record = read_record(cache, base)
    inside = key[len(base) + 1 :] if key != base else ""
    there: Files = {}
    for rel, value in record.files.items():
        if not inside or rel == inside or rel.startswith(f"{inside}/"):
            there[rel[len(inside) :].lstrip("/")] = value
    if differs := [r for r, v in files.items() if r in there and there[r][1] != v[1]]:
        names = ", ".join(join(key, r) for r in differs[:5])
        raise CacheError(f"{cache.spec_of(base)} already has a different {names}: use a new path")
    if absent := sorted(set(files) - set(there)):
        if not source.is_dir():
            raise CacheError(f"{cache.spec_of(key)} is inside a pack and is not in it")
        upload(cache, key, source, absent)
        after = cache.listing(key)
        if bad := [r for r in absent if after.get(r, (0, ""))[1] != files[r][1]]:
            raise CacheError(
                f"{cache.spec_of(key)}: {', '.join(bad[:5])} do not match after the upload"
            )
    return bool(set(there) - set(files))


def _file_one(cache: Cache, key: str, source: Path, md5: str) -> dict[str, Any]:
    there = cache.stat(key)
    if there is None:
        if "/" in key:
            cache.mkdir(key.rsplit("/", 1)[0])
        cache.rclone("copyto", "--immutable", str(source), cache.spec_of(key))
        there = cache.stat(key)
        if there is None:
            raise CacheError(f"{cache.spec_of(key)} is not there after the upload")
    if there.get("IsDir") or (there.get("Hashes") or {}).get("md5") != md5:
        raise CacheError(f"{cache.spec_of(key)} is already there and differs: use a new path")
    return {}


def _file_folder(
    cache: Cache, key: str, source: Path, files: Files, packed: bool | None
) -> tuple[dict[str, Any], bool]:
    """A folder with no pack on Drive: (its packs, whether Drive holds more than is here)."""
    spec = cache.spec_of(key)
    there = cache.stat(key)
    if there is not None and not there.get("IsDir"):
        raise CacheError(f"{spec} is a file: use a new path")
    listed = cache.listing(key) if there else {}
    more = any(r not in files and r not in (RECORD_META, FILING) and "_pack" not in r
               for r in listed)  # fmt: skip
    if differs := [r for r, v in files.items() if r in listed and listed[r][1] != v[1]]:
        raise CacheError(f"{spec} already has a different {', '.join(differs[:5])}: use a new path")
    absent = sorted(set(files) - set(listed))
    if not absent:  # filed before, or by someone else, as loose files
        _finish(cache, key, source, files, listed)
        return {}, more
    # A folder partly there as loose files is finished the same way.
    pack_it = (should_pack(files) if packed is None else packed) and len(absent) == len(files)
    cache.mkdir(key)
    if FILING not in listed:
        cache.drive.write_bytes(cache.on_drive(f"{key}/{FILING}"), b"filing\n")
    packs: dict[str, Any] = {}
    if pack_it:
        with cache.scratch() as tmp:
            _room(cache, key, tmp, sum(s for s, _ in files.values()))
            archive, md5 = pack(source, files, tmp, cache.tar)
            there_as = f"{key}/{archive.name}"
            cache.rclone("copyto", "--immutable", *CHUNK, str(archive), cache.spec_of(there_as))
            if cache.md5_on_drive(there_as) != md5:
                raise CacheError(f"{spec}/{archive.name} does not match after the upload")
            _unchanged(cache, key, source, files)
            index = index_bytes(archive.name, md5, archive.stat().st_size, files)
            cache.drive.write_bytes(cache.on_drive(f"{key}/{PACK_INDEX}"), index)
            packs = {"": [archive.name, md5]}
    else:
        upload(cache, key, source, absent)
        after = cache.listing(key)
        if bad := [r for r, v in files.items() if after.get(r, (0, ""))[1] != v[1]]:
            raise CacheError(f"{spec}: {', '.join(bad[:5])} do not match after the upload")
    _finish(cache, key, source, files, {**listed, FILING: (0, "")})
    return packs, more


def _room(cache: Cache, key: str, tmp: Path, size: int) -> None:
    """The pack of `size` bytes of files is made here before it is sent. Filing is how a full disk
    gets room, so it may go below the cache's own floor, but not to the end of the disk."""
    free = shutil.disk_usage(tmp).free - cache.reserve(tmp, size)
    if free - size < min(cache.spec.keep_free_gib, PACK_FREE_GIB) * GIB:
        raise CacheError(
            f"{cache.shown(key)}: its pack may take up to {size / GIB:.1f} GiB here before it is "
            f"sent, and {free / GIB:.1f} GiB is free. File its subfolders one at a time, or "
            "free space first"
        )


def _unchanged(cache: Cache, key: str, source: Path, files: Files) -> None:
    if files_of(cache, key, source, quiet=True) != files:
        raise CacheError(f"{source} changed while it was being filed: file it once it is finished")


def _finish(cache: Cache, key: str, source: Path, files: Files, listed: Files) -> None:
    """The folder is checked: say what it is (`asset.json`), then drop the unfinished mark."""
    _unchanged(cache, key, source, files)
    if RECORD_META not in listed:
        try:
            own = json.loads((source / RECORD_META).read_text())
        except (OSError, ValueError):
            own = {}
        kept = {k: own[k] for k in ("owner", "purpose", "rebuild") if k in own}
        record = {
            "designation": "keep",
            "record": "this",
            **kept,
            "filed": datetime.date.fromtimestamp(cache.now()).isoformat(),
            "files": len(files),
            "bytes": sum(s for s, _ in files.values()),
        }
        cache.drive.write_json(cache.on_drive(f"{key}/{RECORD_META}"), record)
    if FILING in listed:
        cache.rclone("deletefile", cache.spec_of(f"{key}/{FILING}"))
