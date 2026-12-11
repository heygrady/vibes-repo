"""The dataset manifest: what one published version of a dataset is made of.

One `manifest.json` beside the version's files (the `vibes-store` skill, `datasets.md`). Its
bytes are pinned by readers and catalogs, so it is written once, deterministically, and never
rewritten: a fix is a new version.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import os
import subprocess
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from vibes_store.errors import ManifestError, Published

FORMAT = "vibes-store/1"  # the `manifest` key: tells this shape from a store's older ones
NAME = "manifest.json"
SHARED = ("dataset", "version", "schema_version", "code", "inputs", "files", "sort", "created_at")


class GitReader:
    """The one place git runs: (exit code, stdout) of `git <args>` in `cwd`. Tests swap
    `git_reader` for a fake (a fixture, restored after)."""

    def run(self, args: list[str], cwd: Path) -> tuple[int, str]:
        out = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
        return out.returncode, out.stdout


git_reader = GitReader()


@dataclass(frozen=True)
class Code:
    """What wrote the version: the package, its commit, and whether the tree was dirty."""

    package: str
    commit: str
    path: str | None = None  # the builder module or command, when it helps
    dirty: bool = False

    @classmethod
    def from_git(cls, package: str, cwd: Path, path: str | None = None) -> Code:
        """The commit `cwd` is at, dirty when `cwd`'s tree has changes; "unknown" outside git."""

        def git(*args: str) -> str:
            code, out = git_reader.run(list(args), cwd)
            return out.strip() if code == 0 else ""

        commit = git("rev-parse", "HEAD") or "unknown"
        return cls(package, commit, path, bool(git("status", "--porcelain", "--", ".")))

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"package": self.package, "commit": self.commit}
        if self.path is not None:
            out["path"] = self.path
        out["dirty"] = self.dirty
        return out


@dataclass(frozen=True)
class Input:
    """A pinned version this one was built from; `sha256` is that version's manifest sha."""

    dataset: str
    version: str
    sha256: str

    def to_dict(self) -> dict[str, Any]:
        return {"dataset": self.dataset, "version": self.version, "sha256": self.sha256}


FILE_KEYS = ("path", "sha256", "bytes", "rows")


@dataclass(frozen=True)
class FileEntry:
    """One data file of the version, relative to the manifest's folder. `extra` holds what a store
    says per file (a partition's table or source range), after the shared keys."""

    path: str
    sha256: str
    bytes: int
    rows: int | None = None  # None only for files that are not tables
    extra: Mapping[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        clash = set(self.extra) & set(FILE_KEYS)
        if clash:
            raise ManifestError(f"file extras shadow shared keys: {sorted(clash)}")

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {"path": self.path, "sha256": self.sha256, "bytes": self.bytes}
        if self.rows is not None:
            out["rows"] = self.rows
        out.update(self.extra)
        return out

    @classmethod
    def from_dict(cls, f: Mapping[str, Any]) -> FileEntry:
        extra = {k: v for k, v in f.items() if k not in FILE_KEYS}
        return cls(f["path"], f["sha256"], f["bytes"], f.get("rows"), extra)


@dataclass(frozen=True)
class Manifest:
    dataset: str
    version: str
    schema_version: str
    code: Code
    files: tuple[FileEntry, ...]
    created_at: str  # ISO 8601, UTC, "Z"
    inputs: tuple[Input, ...] = ()
    sort: tuple[str, ...] = ()
    extra: Mapping[str, Any] = field(default_factory=dict)  # the store's own keys

    def __post_init__(self) -> None:
        for name in ("dataset", "version", "schema_version"):
            if not getattr(self, name):
                raise ManifestError(f"{name} is required")
        clash = set(self.extra) & {*SHARED, "manifest"}
        if clash:
            raise ManifestError(f"extra keys shadow shared ones: {sorted(clash)}")
        paths = [f.path for f in self.files]
        if len(paths) != len(set(paths)):
            raise ManifestError("a file is listed twice")
        if any(Path(p).is_absolute() or ".." in Path(p).parts for p in paths):
            raise ManifestError("file paths are relative to the manifest's folder")

    def to_dict(self) -> dict[str, Any]:
        out: dict[str, Any] = {
            "manifest": FORMAT,
            "dataset": self.dataset,
            "version": self.version,
            "schema_version": self.schema_version,
            "code": self.code.to_dict(),
            "inputs": [i.to_dict() for i in self.inputs],
            "files": [f.to_dict() for f in self.files],
            "sort": list(self.sort),
            "created_at": self.created_at,
        }
        out.update(self.extra)
        return out

    def to_bytes(self) -> bytes:
        """The exact bytes written: stable key order, two-space indent, a final newline."""
        return (json.dumps(self.to_dict(), indent=2, ensure_ascii=False) + "\n").encode()

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> Manifest:
        if data.get("manifest") != FORMAT:
            raise ManifestError(f"not a {FORMAT} manifest (manifest={data.get('manifest')!r})")
        missing = [k for k in SHARED if k not in data]
        if missing:
            raise ManifestError(f"missing keys: {missing}")
        try:
            c = data["code"]
            return cls(
                dataset=data["dataset"],
                version=data["version"],
                schema_version=data["schema_version"],
                code=Code(c["package"], c["commit"], c.get("path"), c.get("dirty", False)),
                inputs=tuple(
                    Input(i["dataset"], i["version"], i["sha256"]) for i in data["inputs"]
                ),
                files=tuple(FileEntry.from_dict(f) for f in data["files"]),
                sort=tuple(data["sort"]),
                created_at=data["created_at"],
                extra={k: v for k, v in data.items() if k not in {*SHARED, "manifest"}},
            )
        except (KeyError, TypeError) as e:
            raise ManifestError(f"malformed manifest: {e!r}") from e


def now() -> str:
    """The current instant as the manifest writes it."""
    return datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def sha256_file(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while block := f.read(chunk):
            h.update(block)
    return h.hexdigest()


def parquet_rows(path: Path) -> int:
    """Rows in a Parquet file, from its footer (needs pyarrow)."""
    pq = importlib.import_module("pyarrow.parquet")  # optional: only stores with Parquet need it
    return pq.read_metadata(path).num_rows


def describe(folder: Path, paths: Iterable[str]) -> tuple[FileEntry, ...]:
    """File entries for `paths` (relative to `folder`), sorted; rows read from Parquet footers."""
    entries = []
    for rel in sorted(paths):
        p = folder / rel
        rows = parquet_rows(p) if p.suffix == ".parquet" else None
        entries.append(FileEntry(rel, sha256_file(p), p.stat().st_size, rows))
    return tuple(entries)


def write(folder: Path, manifest: Manifest) -> str:
    """Write `folder/manifest.json` (temp, then rename) and return the sha256 of its bytes.

    Refuses when one is there already (`Published`)."""
    target = folder / NAME
    if target.exists():
        raise Published(f"{target} exists; a published version is never rewritten")
    data = manifest.to_bytes()
    tmp = folder / f".{NAME}.tmp"
    tmp.write_bytes(data)
    os.replace(tmp, target)
    return hashlib.sha256(data).hexdigest()


def read(folder_or_file: Path) -> Manifest:
    path = folder_or_file / NAME if folder_or_file.is_dir() else folder_or_file
    try:
        data = json.loads(path.read_bytes())
    except FileNotFoundError as e:
        raise ManifestError(f"no manifest at {path}") from e
    except json.JSONDecodeError as e:
        raise ManifestError(f"{path} is not JSON: {e}") from e
    return Manifest.from_dict(data)


def is_current(folder_or_file: Path) -> bool:
    """Whether the manifest there is this shape (a store reading older versions branches on it)."""
    path = folder_or_file / NAME if folder_or_file.is_dir() else folder_or_file
    try:
        return json.loads(path.read_bytes()).get("manifest") == FORMAT
    except (OSError, json.JSONDecodeError, AttributeError):
        return False


def verify(folder: Path, manifest: Manifest) -> list[str]:
    """Problems with the files against the manifest: missing, wrong size, wrong sha. Empty if
    the version is whole."""
    problems = []
    for f in manifest.files:
        p = folder / f.path
        if not p.is_file():
            problems.append(f"missing: {f.path}")
        elif p.stat().st_size != f.bytes:
            problems.append(f"size differs: {f.path}")
        elif sha256_file(p) != f.sha256:
            problems.append(f"sha256 differs: {f.path}")
    return problems
