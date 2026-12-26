"""The packed form of a folder of many small files (docs/cache.md): one `tar.zst` and
`_pack.json`, the list of what is in it. Drive creates only a few files a second. Needs a `tar`
with `--zstd` (macOS's bsdtar and GNU tar both have it)."""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections.abc import Sequence
from functools import lru_cache
from pathlib import Path
from typing import IO

from vibes_store.cache_base import Cache, CacheError, Files
from vibes_store.cache_tar import Tar
from vibes_store.drive import _md5
from vibes_store.errors import StoreError

PACK_FILES = 200  # pack a folder with at least this many files ...
PACK_MEAN = 4 * 2**20  # ... that are on average smaller than this
ARGS_MAX = 100_000  # characters of names given to tar
KEEP_S = 2 * 3600  # a pack only part of which was fetched stays this long after its last use ...
KEEP_BYTES = 2**30  # ... unless it is larger than this


def should_pack(files: Files) -> bool:
    return len(files) >= PACK_FILES and sum(s for s, _ in files.values()) / len(files) < PACK_MEAN


def pack(folder: Path, files: Files, work: Path, tar: Tar) -> tuple[Path, str]:
    """`files` of `folder` in one archive under `work`, proven by unpacking it: (path, md5). Its
    name carries its own md5, so an upload never meets a different file of the same name."""
    names = work / "names"
    names.write_text("".join(f"{rel}\n" for rel in sorted(files)))
    archive = work / "pack.tar.zst"
    tar("-cf", str(archive), "-C", str(folder), "-T", str(names))
    if not holds(archive, files, tar):  # a hard link in it reads as empty: unpack it to see
        unpack(archive, work / "check", files, tar)
    md5 = _md5(archive)
    named = work / f"_pack-{md5[:12]}.tar.zst"
    archive.rename(named)
    return named, md5


def holds(archive: Path, files: Files, tar: Tar) -> bool:
    """Whether `archive` is exactly `files`, in the order `pack` names them: read through, with
    nothing written to disk."""
    same = False

    def read(out: IO[bytes]) -> None:
        nonlocal same
        for rel in sorted(files):
            left, md5 = files[rel]
            found = hashlib.md5(usedforsecurity=False)
            while left and (some := out.read(min(left, 2**20))):
                found.update(some)
                left -= len(some)
            if left or found.hexdigest() != md5:
                return
        same = not out.read(1)

    tar("-xOf", str(archive), read=read)
    return same


def unpack(archive: Path, into: Path, files: Files, tar: Tar, *, only: Sequence[str] = ()) -> None:
    """Extract `archive`, or `only` these paths in it, into `into` and check every file in
    `files`."""
    into.mkdir(parents=True, exist_ok=True)
    # bsdtar reads a name as a pattern: one with a pattern's characters is got by taking all.
    plain = not any(re.search(r"[*?\[\]\\]|^-", name) for name in only)
    some = only if plain and sum(map(len, only)) < ARGS_MAX else ()
    try:
        tar("-xf", str(archive), "-C", str(into), *some)
    except StoreError:
        if not some:
            raise
        tar("-xf", str(archive), "-C", str(into))  # one is a hard link to a file outside `only`
    for rel, (_, md5) in files.items():
        if not (into / rel).is_file() or _md5(into / rel) != md5:
            raise CacheError(f"{archive.name}: {rel} is not what the pack's index says")


def index_bytes(name: str, md5: str, size: int, files: Files) -> bytes:
    body = {
        "pack": name,
        "md5": md5,
        "size": size,
        "files": {rel: list(v) for rel, v in sorted(files.items())},
    }
    return (json.dumps(body) + "\n").encode()


@lru_cache(maxsize=4)  # one index can name 20,000 files, and every unit in the pack asks for it
def read_index(data: bytes) -> tuple[str, str, int, Files]:
    raw = json.loads(data)
    files = {rel: (int(s), str(m)) for rel, (s, m) in raw["files"].items()}
    if any(rel.startswith("/") or ".." in rel.split("/") for rel in files):
        raise CacheError("the pack's index names a path outside its folder")
    return raw["pack"], raw["md5"], int(raw["size"]), files


def _kept_at(cache: Cache, md5: str) -> Path:
    return cache.state_dir / "packs" / f"{md5}.tar.zst"


def kept(cache: Cache, md5: str) -> Path | None:
    """The pack with this md5 when an earlier fetch left it here, now used again."""
    path = _kept_at(cache, md5)
    try:
        os.utime(path, (cache.now(), cache.now()))
    except FileNotFoundError:
        return None
    return path


def keep(cache: Cache, archive: Path, md5: str) -> Path:
    """Leave a downloaded, checked pack for the next fetch from it; where it is now."""
    if archive.stat().st_size > KEEP_BYTES:
        return archive
    path = _kept_at(cache, md5)
    path.parent.mkdir(exist_ok=True)
    os.utime(archive, (cache.now(), cache.now()))
    os.replace(archive, path)
    return path


def drop_kept(cache: Cache) -> None:
    """Remove the packs left for a next fetch that did not come."""
    for path in (cache.state_dir / "packs").glob("*.tar.zst"):
        if cache.now() - path.stat().st_mtime > KEEP_S:
            path.unlink(missing_ok=True)
