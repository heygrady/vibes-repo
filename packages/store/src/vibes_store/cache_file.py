"""`file`: copy a finished local folder to the Drive record at the same path and check it there
(docs/cache.md). Nothing on Drive is ever replaced."""

from __future__ import annotations

import datetime
import json
from pathlib import Path
from typing import Any

from vibes_store.cache_base import (
    FILING,
    PACK_INDEX,
    RECORD_META,
    Cache,
    CacheError,
    Files,
    ancestors,
    at,
    hash_tree,
)
from vibes_store.cache_fetch import covering, enter
from vibes_store.cache_pack import index_bytes, pack, read_index, should_pack
from vibes_store.drive import _md5

CHUNK = ("--drive-chunk-size", "64M")


def file(cache: Cache, path: str | Path, *, packed: bool | None = None) -> str:
    """File `path` (a finished file or folder) on Drive; its Drive path. Already there and the
    same is fine; a different file there is refused. `packed` forces the form of a new folder."""
    key = cache.key(path)
    source = cache.seen(key)
    if not source.exists():
        source = cache.local(key)
    if not source.exists():
        raise CacheError(f"{cache.shown(key)} does not exist")
    with cache.locked():
        held = next((a for a in ancestors(key) if cache.stat(f"{a}/{PACK_INDEX}")), None)
        if held:
            raise CacheError(f"{cache.spec_of(held)} is a packed record: file at a new path")
        if source.is_dir():
            files = _files_of(source)
            if not files:
                raise CacheError(f"{cache.shown(key)} holds no files")
            if bad := [r for r in files if r.rsplit("/", 1)[-1].startswith(("_pack", FILING))]:
                raise CacheError(f"{bad[0]}: names beginning `_pack` and `{FILING}` are reserved")
            packs = _file_folder(cache, key, source, files, packed)
        else:
            files = {"": (source.stat().st_size, _md5(source))}
            packs = _file_one(cache, key, source, files[""][1])
        if source.resolve().is_relative_to(cache.dir.resolve()):
            state = cache.load()  # filed from the cache folder: it may be evicted now
            if covering(state, key) in (None, key):
                stats = {r: [s, m, at(source, r).stat().st_mtime_ns] for r, (s, m) in files.items()}
                enter(cache, state, key, stats, packs)
    return cache.spec_of(key)


def _files_of(source: Path) -> Files:
    files = hash_tree(source)
    files.pop(RECORD_META, None)
    return files


def _file_one(cache: Cache, key: str, source: Path, md5: str) -> dict[str, Any]:
    there = cache.stat(key)
    if there is None:
        if "/" in key:
            cache.rclone("mkdir", cache.spec_of(key.rsplit("/", 1)[0]))
        cache.rclone("copyto", "--immutable", str(source), cache.spec_of(key))
        there = cache.stat(key)
        if there is None:
            raise CacheError(f"{cache.spec_of(key)} is not there after the upload")
    if there.get("IsDir") or (there.get("Hashes") or {}).get("md5") != md5:
        raise CacheError(f"{cache.spec_of(key)} is already there and differs: use a new path")
    return {}


def _file_folder(
    cache: Cache, key: str, source: Path, files: Files, packed: bool | None
) -> dict[str, Any]:
    spec = cache.spec_of(key)
    there = cache.stat(key)
    if there is not None and not there.get("IsDir"):
        raise CacheError(f"{spec} is a file: use a new path")
    listed = cache.listing(key) if there else {}
    if PACK_INDEX in listed:
        name, md5, _, held = read_index(cache.drive.read_bytes(f"{key}/{PACK_INDEX}"))
        if held != files or listed.get(name, (0, ""))[1] != md5:
            raise CacheError(f"{spec} is already there and differs: use a new path")
        _finish(cache, key, source, files, listed)
        return {"": [name, md5]}
    if differs := [r for r, v in files.items() if r in listed and listed[r][1] != v[1]]:
        raise CacheError(f"{spec} already has a different {', '.join(differs[:5])}: use a new path")
    absent = sorted(set(files) - set(listed))
    if not absent:  # filed before, or by someone else, as loose files
        _finish(cache, key, source, files, listed)
        return {}
    # A folder partly there as loose files is finished the same way.
    pack_it = (should_pack(files) if packed is None else packed) and len(absent) == len(files)
    # One mkdir before the parallel copy: parallel copies make two folders of one name.
    cache.rclone("mkdir", spec)
    if FILING not in listed:
        cache.drive.write_bytes(f"{key}/{FILING}", b"filing\n")
    packs: dict[str, Any] = {}
    with cache.scratch() as tmp:
        if pack_it:
            archive, md5 = pack(source, files, tmp, cache.tar)
            there_as = f"{key}/{archive.name}"
            cache.rclone("copyto", "--immutable", *CHUNK, str(archive), cache.spec_of(there_as))
            if cache.md5_on_drive(there_as) != md5:
                raise CacheError(f"{spec}/{archive.name} does not match after the upload")
            _unchanged(source, files)
            index = index_bytes(archive.name, md5, archive.stat().st_size, files)
            cache.drive.write_bytes(f"{key}/{PACK_INDEX}", index)
            packs = {"": [archive.name, md5]}
        else:
            names = tmp / "names"
            names.write_text("".join(f"{r}\n" for r in absent))
            todo = ("--files-from-raw", str(names), str(source), spec)
            cache.rclone("copy", "--immutable", *CHUNK, *todo)
            after = cache.listing(key)
            if bad := [r for r, v in files.items() if after.get(r, (0, ""))[1] != v[1]]:
                raise CacheError(f"{spec}: {', '.join(bad[:5])} do not match after the upload")
    _finish(cache, key, source, files, {**listed, FILING: (0, "")})
    return packs


def _unchanged(source: Path, files: Files) -> None:
    if _files_of(source) != files:
        raise CacheError(f"{source} changed while it was being filed: file it once it is finished")


def _finish(cache: Cache, key: str, source: Path, files: Files, listed: Files) -> None:
    """The folder is checked: say what it is (`asset.json`), then drop the unfinished mark."""
    _unchanged(source, files)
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
        cache.drive.write_json(f"{key}/{RECORD_META}", record)
    if FILING in listed:
        cache.rclone("deletefile", cache.spec_of(f"{key}/{FILING}"))
