"""Writing and copying a multi-file version: into `<folder>.partial`, described, verified, then
renamed, so a reader never sees half a version and a published one is never rewritten."""

from __future__ import annotations

import hashlib
import json
import shutil
from collections.abc import Callable, Iterable, Mapping
from dataclasses import replace
from pathlib import Path
from typing import Any

from vibes_store import manifest as m
from vibes_store.errors import Damaged, Published

ASSET = "asset.json"  # the disk-upkeep record; not a data file
RECORDS = {m.NAME, ASSET, f".{m.NAME}.tmp"}


def partial_of(folder: Path) -> Path:
    return folder.with_name(folder.name + ".partial")


def data_files(folder: Path) -> list[str]:
    """Every file under `folder` except the manifest and the asset record, relative, sorted."""
    return sorted(
        p.relative_to(folder).as_posix()
        for p in folder.rglob("*")
        if p.is_file() and p.relative_to(folder).as_posix() not in RECORDS
    )


def write_version(
    folder: Path,
    fill: Callable[[Path], object],
    *,
    dataset: str,
    version: str,
    schema_version: str,
    code: m.Code,
    inputs: Iterable[m.Input] = (),
    sort: Iterable[str] = (),
    extra: Mapping[str, Any] | None = None,
    file_extra: Callable[[m.FileEntry], Mapping[str, Any]] | None = None,
    asset: Mapping[str, Any] | None = None,
) -> tuple[m.Manifest, str]:
    """Publish one version at `folder`: `fill(partial)` writes the data files, then the manifest
    is built from them (`file_extra` adds a store's per-file keys, such as a partition's source
    range), written, checked and the folder renamed into place. Returns the manifest
    and the sha256 of its bytes (what a catalog records). Refuses an existing `folder`."""
    if folder.exists():
        raise Published(f"{folder} exists; a new version gets a new folder")
    partial = partial_of(folder)
    if partial.exists():
        shutil.rmtree(partial)  # an earlier attempt that never finished
    partial.mkdir(parents=True)
    fill(partial)
    built = m.Manifest(
        dataset=dataset,
        version=version,
        schema_version=schema_version,
        code=code,
        files=tuple(
            replace(f, extra=dict(file_extra(f))) if file_extra else f
            for f in m.describe(partial, data_files(partial))
        ),
        created_at=m.now(),
        inputs=tuple(inputs),
        sort=tuple(sort),
        extra=dict(extra or {}),
    )
    sha = m.write(partial, built)
    if asset is not None:
        (partial / ASSET).write_text(json.dumps(dict(asset), indent=2) + "\n")
    problems = m.verify(partial, built)
    if problems:
        raise Damaged(f"{partial}: {problems}")
    partial.rename(folder)
    return built, sha


def manifest_sha(folder: Path) -> str:
    return hashlib.sha256((folder / m.NAME).read_bytes()).hexdigest()


def check_version(folder: Path, expected_sha: str | None = None) -> m.Manifest:
    """The version's manifest, after checking every file against it (and the manifest against
    the sha a catalog recorded, when given). Raises `Damaged`."""
    if expected_sha is not None and manifest_sha(folder) != expected_sha:
        raise Damaged(f"{folder}: manifest differs from the catalog's sha256")
    found = m.read(folder)
    problems = m.verify(folder, found)
    if problems:
        raise Damaged(f"{folder}: {problems}")
    return found


def copy_version(src: Path, dst: Path, *, asset: Mapping[str, Any] | None = None) -> m.Manifest:
    """Copy a published version (a checkout, a push to the archive): into `dst.partial`, checked
    against the source's manifest, then renamed. `asset` replaces the copy's `asset.json` (a
    checkout records its own designation and lease). Refuses an existing `dst`."""
    if dst.exists():
        raise Published(f"{dst} exists")
    source = check_version(src)
    partial = partial_of(dst)
    if partial.exists():
        shutil.rmtree(partial)
    shutil.copytree(src, partial)
    if asset is not None:
        (partial / ASSET).write_text(json.dumps(dict(asset), indent=2) + "\n")
    if manifest_sha(partial) != manifest_sha(src) or m.verify(partial, source):
        raise Damaged(f"{partial}: the copy does not match {src}")
    partial.rename(dst)
    return source
