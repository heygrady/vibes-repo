"""The packed form of a part with many small files, staged as `vibes_drive_pack.py` beside the
Drive helper (docs/drive-jobs.md). Drive creates 3-4 files a second, so 3,600 small files hold the
machine for 17 minutes; one archive and its index take seconds.

The form is `vibes_store.cache_pack`'s, so `python -m vibes_store.cache fetch` opens it:
`_pack-<first 12 of its md5>.tar.zst`, and `_pack.json` with `pack`, `md5`, `size` and
`files` (path -> [size, md5]). Written by the host's `tar --zstd`, or by Python 3.14's own zstd
where there is no `zstd` program (the 5090). Stdlib only, Python 3.10.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path
from typing import Any

INDEX = "_pack.json"
RESERVED = ("_pack", "_filing")  # names the cache's reader keeps for itself
MIN_FILES = 200  # pack a part with at least this many files ...
MAX_MEAN = 4 * 2**20  # ... that average less than this
WARN_FILES = 500  # an unpacked part with more is said out loud
FILES_A_SECOND = 3  # how fast Drive creates files

Files = dict[str, tuple[int, str]]  # path -> (size, md5)


class BadPack(RuntimeError):
    """A pack that cannot be made or must not be opened."""


def md5(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as fh:
        for block in iter(lambda: fh.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def wanted(files: dict[str, Path]) -> bool:
    """Enough small files to pack, and none with a name the reader keeps for itself."""
    if len(files) < MIN_FILES or any(r.rsplit("/", 1)[-1].startswith(RESERVED) for r in files):
        return False
    return sum(p.stat().st_size for p in files.values()) / len(files) < MAX_MEAN


def warning(part: str, count: int) -> str | None:
    if count <= WARN_FILES:
        return None
    minutes = max(1, round(count / FILES_A_SECOND / 60))
    return (
        f"{part}: {count} files, about {minutes} min to file at {FILES_A_SECOND} a second with "
        'this machine held. `"drive": {"pack": true}` files them as one archive'
    )


def loose_note(name: str, sizes: list[int]) -> str | None:
    """Said before an input of many small files is fetched: each costs a round trip to Drive."""
    if len(sizes) <= WARN_FILES or sum(sizes) / len(sizes) >= MAX_MEAN:
        return None
    mean = sum(sizes) / len(sizes) / 1e3
    return (
        f"input {name} is {len(sizes)} loose files averaging {mean:.0f} KB: "
        "slow to list and to copy. Pack it where it is written: Parquet or tar shards, or "
        '`"drive": {"pack": true}` in the job that files it'
    )


def _python_zstd() -> bool:
    """Use Python's zstd: no `zstd` program for tar to call, and a Python that has its own."""
    return shutil.which("zstd") is None and sys.version_info >= (3, 14)


def _create(archive: Path, folder: Path, names: Path) -> None:
    if not _python_zstd():
        _tar("-h", "-cf", str(archive), "-C", str(folder), "-T", str(names))
        return
    try:
        with _open(archive, "w:zst") as tf:
            tf.dereference = True
            for name in names.read_text().splitlines():
                tf.add(folder / name, arcname=name)
    except (tarfile.TarError, OSError) as e:
        raise BadPack(f"python's tar failed: {e}") from e


def _extract(archive: Path, into: Path) -> None:
    if not _python_zstd():
        _tar("-xf", str(archive), "-C", str(into))
        return
    try:
        with _open(archive, "r:zst") as tf:
            tf.extractall(into, filter="data")
    except (tarfile.TarError, OSError) as e:
        raise BadPack(f"python's tar failed: {e}") from e


def _open(archive: Path, mode: str) -> Any:
    opener: Any = tarfile.open  # typeshed's modes follow the oldest Python we support
    return opener(archive, mode)


def _tar(*args: str) -> None:
    env = {**os.environ, "COPYFILE_DISABLE": "1"}  # no `._` files from macOS
    try:
        done = subprocess.run(["tar", "--zstd", *args], capture_output=True, check=False, env=env)
    except OSError as e:
        raise BadPack(f"tar did not start: {e}") from e
    if done.returncode != 0:
        raise BadPack(f"tar --zstd failed: {done.stderr.decode(errors='replace').strip()[-200:]}")


def pack(folder: Path, files: dict[str, Path], into: Path) -> tuple[Path, Path]:
    """`files` (under `folder`) as one archive and its index in `into`, proven by unpacking it."""
    listed = {rel: (p.stat().st_size, md5(p)) for rel, p in sorted(files.items())}
    names = into / "names"
    names.write_text("".join(f"./{rel}\n" for rel in listed))  # `./`: never read as an option
    archive = into / "pack.tar.zst"
    _create(archive, folder, names)
    names.unlink()
    unpack(archive, into / "check", listed)
    shutil.rmtree(into / "check")
    digest = md5(archive)
    named = into / f"_pack-{digest[:12]}.tar.zst"
    archive.rename(named)
    body = {
        "pack": named.name,
        "md5": digest,
        "size": named.stat().st_size,
        "files": {rel: list(v) for rel, v in listed.items()},
    }
    index = into / INDEX
    index.write_text(json.dumps(body) + "\n")
    return named, index


def read_index(data: bytes) -> tuple[str, Files] | None:
    """(archive name, its files), or None when this is a job's own file of that name. An index
    naming a path outside its folder is refused."""
    try:
        raw: Any = json.loads(data)
        name = str(raw["pack"])
        files = {str(rel): (int(s), str(m)) for rel, (s, m) in raw["files"].items()}
    except (ValueError, KeyError, TypeError, AttributeError):
        return None
    for rel in [name, *files]:
        if not rel or rel.startswith("/") or ".." in rel.split("/"):
            raise BadPack(f"the pack's index names a path outside its folder: {rel!r}")
    if "/" in name:
        raise BadPack(f"the pack's index names an archive in another folder: {name!r}")
    return name, files


def unpack(archive: Path, into: Path, files: Files) -> None:
    """Extract `archive` into the empty folder `into` and check every file the index lists."""
    into.mkdir(parents=True)
    _extract(archive, into)
    for rel, (size, digest) in files.items():
        got = into / rel
        if not got.is_file() or got.stat().st_size != size or md5(got) != digest:
            raise BadPack(f"{archive.name}: {rel} is not what the pack's index says")


def expand(folder: Path, listed: set[str]) -> None:
    """Open every pack among the downloaded `listed` paths under `folder`, at any depth, then drop
    the archive and its index. A loose file beside a pack is a later addition and wins."""
    for at in sorted(p for p in listed if p.rsplit("/", 1)[-1] == INDEX):
        base = at[: -len(INDEX)]
        index = read_index((folder / at).read_bytes())
        if index is None:
            continue
        name, files = index
        if base + name not in listed:
            raise BadPack(f"{at} names {name}, which is not beside it")
        opened = folder / ".unpack"
        shutil.rmtree(opened, ignore_errors=True)
        unpack(folder / base / name, opened, files)
        for rel in files:
            if base + rel not in listed:
                (folder / base / rel).parent.mkdir(parents=True, exist_ok=True)
                os.replace(opened / rel, folder / base / rel)
        shutil.rmtree(opened)
        (folder / base / name).unlink()
        (folder / at).unlink()
