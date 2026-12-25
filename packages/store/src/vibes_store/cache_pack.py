"""The packed form of a folder of many small files (docs/cache.md): one `tar.zst` and
`_pack.json`, the list of what is in it. Drive creates only a few files a second. Needs a `tar`
with `--zstd` (macOS's bsdtar and GNU tar both have it)."""

from __future__ import annotations

import json
from pathlib import Path

from vibes_store.cache_base import CacheError, Files
from vibes_store.cache_tar import Tar
from vibes_store.drive import _md5

PACK_FILES = 200  # pack a folder with at least this many files ...
PACK_MEAN = 4 * 2**20  # ... that are on average smaller than this


def should_pack(files: Files) -> bool:
    return len(files) >= PACK_FILES and sum(s for s, _ in files.values()) / len(files) < PACK_MEAN


def pack(folder: Path, files: Files, work: Path, tar: Tar) -> tuple[Path, str]:
    """`files` of `folder` in one archive under `work`, proven by unpacking it: (path, md5). Its
    name carries its own md5, so an upload never meets a different file of the same name."""
    names = work / "names"
    names.write_text("".join(f"{rel}\n" for rel in sorted(files)))
    archive = work / "pack.tar.zst"
    tar("-cf", str(archive), "-C", str(folder), "-T", str(names))
    unpack(archive, work / "check", files, tar)
    md5 = _md5(archive)
    named = work / f"_pack-{md5[:12]}.tar.zst"
    archive.rename(named)
    return named, md5


def unpack(archive: Path, into: Path, files: Files, tar: Tar) -> None:
    """Extract `archive` into `into` and check every file in `files`."""
    into.mkdir(parents=True, exist_ok=True)
    tar("-xf", str(archive), "-C", str(into))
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


def read_index(data: bytes) -> tuple[str, str, int, Files]:
    raw = json.loads(data)
    files = {rel: (int(s), str(m)) for rel, (s, m) in raw["files"].items()}
    if any(rel.startswith("/") or ".." in rel.split("/") for rel in files):
        raise CacheError("the pack's index names a path outside its folder")
    return raw["pack"], raw["md5"], int(raw["size"]), files
