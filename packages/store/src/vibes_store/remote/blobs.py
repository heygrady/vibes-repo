"""The blob store a version is published to: keys are `/`-separated strings, values are files.
`Blobs` is the whole surface `publish` and `fetch` need; `DirBlobs` is a folder standing in for a
bucket (tests, a mounted drive); `S3Blobs` (`remote/s3.py`, the `s3` extra) is R2 or any S3."""

from __future__ import annotations

import builtins
import os
import shutil
from pathlib import Path
from typing import Protocol

from vibes_store.errors import StoreError


class Blobs(Protocol):
    def put(self, key: str, source: Path) -> None:
        """Store `source`'s bytes under `key`, replacing what is there."""
        ...

    def get(self, key: str, target: Path) -> None:
        """Write the bytes under `key` to `target` (its folder exists). Raises `KeyError` when
        the key is missing."""
        ...

    def exists(self, key: str) -> bool: ...

    def list(self, prefix: str) -> builtins.list[str]:
        """Every key that starts with `prefix`, sorted."""
        ...


def check_key(key: str) -> str:
    parts = key.split("/")
    if not key or key.startswith("/") or any(p in ("", ".", "..") for p in parts):
        raise StoreError(f"bad blob key {key!r}")
    return key


class DirBlobs:
    """A folder as a bucket. For tests and for a mounted drive; not for production sharing."""

    def __init__(self, root: Path) -> None:
        self.root = root

    def _path(self, key: str) -> Path:
        return self.root / check_key(key)

    def put(self, key: str, source: Path) -> None:
        target = self._path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(target.name + ".tmp")
        shutil.copyfile(source, tmp)
        os.replace(tmp, target)  # an object is whole or absent, as in a bucket

    def get(self, key: str, target: Path) -> None:
        path = self._path(key)
        if not path.is_file():
            raise KeyError(key)
        shutil.copyfile(path, target)

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def list(self, prefix: str) -> builtins.list[str]:
        if not self.root.is_dir():
            return []
        keys = (p.relative_to(self.root).as_posix() for p in self.root.rglob("*") if p.is_file())
        return sorted(k for k in keys if k.startswith(prefix) and not k.endswith(".tmp"))
