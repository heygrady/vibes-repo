"""Publish a version to a remote and fetch one back (docs/remote.md). The catalog row is written
last, after every upload is read back and checked against the manifest, so a reader never sees a
version whose bytes are missing; a fetch is verified in a temp folder before it becomes visible."""

from __future__ import annotations

import hashlib
import shutil
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from vibes_store import manifest as m
from vibes_store.catalog import Catalog, Entry
from vibes_store.errors import Damaged, Published, StoreError
from vibes_store.remote.blobs import Blobs
from vibes_store.version import partial_of

WORKERS = 8  # market-store's upload concurrency: blocks are small and many, each a few round trips


def location(prefix: str, dataset: str, version: str) -> str:
    """Where a version's objects live: `<prefix>/<dataset>/<version>`."""
    return "/".join(p for p in (prefix.strip("/"), dataset, version) if p)


def publish(
    version_dir: Path,
    manifest: m.Manifest,
    blobs: Blobs,
    catalog: Catalog,
    prefix: str,
    *,
    workers: int = WORKERS,
) -> Entry:
    """Upload a version's files and manifest under `prefix`, check each object against the
    manifest, then register it. Already registered with the same manifest: nothing is uploaded.
    A different manifest under the same dataset and version raises `Published`. A failure before
    the last step leaves the catalog untouched, and publishing again resumes."""
    sha = hashlib.sha256((version_dir / m.NAME).read_bytes()).hexdigest()
    if (version_dir / m.NAME).read_bytes() != manifest.to_bytes():
        raise Damaged(f"{version_dir}: manifest.json is not the manifest given")
    where = location(prefix, manifest.dataset, manifest.version)
    entry = Entry(manifest, sha, where)
    found = catalog.get(*entry.key)
    if found is not None:
        if found.manifest_sha256 != sha or found.location != where:
            raise Published(f"{entry.key} is already published with a different manifest")
        return found
    problems = m.verify(version_dir, manifest)
    if problems:
        raise Damaged(f"{version_dir}: {problems}")

    def upload(rel: str, want: str) -> None:
        key = f"{where}/{rel}"
        blobs.put(key, version_dir / rel)
        with tempfile.TemporaryDirectory() as tmp:
            back = Path(tmp) / "back"
            blobs.get(key, back)
            if m.sha256_file(back) != want:
                raise Damaged(f"{key}: the uploaded object does not match the manifest")

    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for done in [pool.submit(upload, f.path, f.sha256) for f in manifest.files]:
            done.result()
    upload(m.NAME, sha)  # the manifest last: its presence says the files are there
    catalog.register(entry)
    return catalog.get(*entry.key) or entry


def fetch(
    dataset: str,
    version: str,
    catalog: Catalog,
    blobs: Blobs,
    dest: Path,
    *,
    workers: int = WORKERS,
) -> m.Manifest:
    """Download a registered version to `dest`: into `dest.partial`, every file and the manifest
    checked against the catalog's, then renamed, so a reader never sees half a version. Refuses
    an unknown or retired version (`StoreError`), an existing `dest` (`Published`) and any
    mismatch (`Damaged`); nothing is left behind on failure."""
    entry = catalog.get(dataset, version)
    if entry is None or entry.state != "published":
        raise StoreError(f"{(dataset, version)} is not a published version in the catalog")
    if dest.exists():
        raise Published(f"{dest} exists")
    partial = partial_of(dest)
    if partial.exists():
        shutil.rmtree(partial)
    partial.mkdir(parents=True)
    try:
        wanted = entry.manifest

        def download(rel: str) -> None:
            target = partial / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            try:
                blobs.get(f"{entry.location}/{rel}", target)
            except KeyError as e:
                raise Damaged(f"{entry.location}/{rel} is missing from the remote") from e

        download(m.NAME)
        if hashlib.sha256((partial / m.NAME).read_bytes()).hexdigest() != entry.manifest_sha256:
            raise Damaged(f"{entry.location}: manifest differs from the catalog's sha256")
        with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
            for done in [pool.submit(download, f.path) for f in wanted.files]:
                done.result()
        problems = m.verify(partial, wanted)
        if problems:
            raise Damaged(f"{entry.location}: {problems}")
        partial.rename(dest)
    except BaseException:
        shutil.rmtree(partial, ignore_errors=True)
        raise
    return wanted
