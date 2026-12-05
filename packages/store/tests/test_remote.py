"""docs/remote.md: publish uploads then registers; fetch verifies then reveals."""

import os
import sqlite3
from pathlib import Path

import pytest
from vibes_store import (
    Code,
    Damaged,
    Manifest,
    Published,
    SQLiteCatalog,
    StoreError,
    check_version,
    remote,
    write_version,
)
from vibes_store.remote.s3 import S3Blobs


def make_version(root: Path, version: str = "v1", payload: bytes = b"a") -> tuple[Path, Manifest]:
    def fill(p: Path) -> None:
        (p / "a.bin").write_bytes(payload * 100)
        (p / "sub").mkdir()
        (p / "sub" / "b.bin").write_bytes(b"bb")

    folder = root / version
    built, _ = write_version(
        folder, fill, dataset="d", version=version, schema_version="1", code=Code("t", "c")
    )
    return folder, built


class Flaky(remote.DirBlobs):
    """Dies on the n-th put: an interrupted publish."""

    def __init__(self, root: Path, die_at: int) -> None:
        super().__init__(root)
        self.puts, self.die_at = 0, die_at

    def put(self, key: str, source: Path) -> None:
        self.puts += 1
        if self.puts == self.die_at:
            raise ConnectionError("network gone")
        super().put(key, source)


@pytest.fixture
def catalog() -> SQLiteCatalog:
    return SQLiteCatalog(sqlite3.connect(":memory:"))


def test_publish_then_fetch_round_trips_byte_identical(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    blobs = remote.DirBlobs(tmp_path / "bucket")
    entry = remote.publish(src, built, blobs, catalog, "shared")
    assert entry.location == "shared/d/v1"
    assert blobs.list("shared/d/v1/") == [
        "shared/d/v1/a.bin",
        "shared/d/v1/manifest.json",
        "shared/d/v1/sub/b.bin",
    ]
    got = remote.fetch("d", "v1", catalog, blobs, tmp_path / "dst" / "v1")
    assert got == built
    for rel in ("a.bin", "sub/b.bin", "manifest.json"):
        assert (tmp_path / "dst" / "v1" / rel).read_bytes() == (src / rel).read_bytes()
    check_version(tmp_path / "dst" / "v1", entry.manifest_sha256)
    assert not (tmp_path / "dst" / "v1.partial").exists()


def test_an_interrupted_publish_registers_nothing_and_resumes(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    with pytest.raises(ConnectionError):
        remote.publish(src, built, Flaky(tmp_path / "b", die_at=2), catalog, "p", workers=1)
    assert catalog.get("d", "v1") is None
    with pytest.raises(StoreError):  # nothing to fetch either
        remote.fetch("d", "v1", catalog, remote.DirBlobs(tmp_path / "b"), tmp_path / "out")
    remote.publish(src, built, remote.DirBlobs(tmp_path / "b"), catalog, "p")
    assert catalog.get("d", "v1") is not None


def test_a_corrupted_blob_is_refused_on_fetch(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    blobs = remote.DirBlobs(tmp_path / "bucket")
    remote.publish(src, built, blobs, catalog, "p")
    (tmp_path / "bucket" / "p/d/v1/a.bin").write_bytes(b"x" * 100)  # same size, other bytes
    with pytest.raises(Damaged):
        remote.fetch("d", "v1", catalog, blobs, tmp_path / "out")
    assert not (tmp_path / "out").exists() and not (tmp_path / "out.partial").exists()


def test_a_missing_blob_and_a_swapped_manifest_are_refused(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    blobs = remote.DirBlobs(tmp_path / "bucket")
    remote.publish(src, built, blobs, catalog, "p")
    (tmp_path / "bucket" / "p/d/v1/sub/b.bin").unlink()
    with pytest.raises(Damaged):
        remote.fetch("d", "v1", catalog, blobs, tmp_path / "o1")
    (tmp_path / "bucket" / "p/d/v1/manifest.json").write_text("{}")
    with pytest.raises(Damaged):
        remote.fetch("d", "v1", catalog, blobs, tmp_path / "o2")


def test_a_bad_upload_is_caught_before_registering(tmp_path: Path, catalog) -> None:
    class Lossy(remote.DirBlobs):
        def put(self, key: str, source: Path) -> None:
            super().put(key, source)
            (self.root / key).write_bytes(b"truncated")

    src, built = make_version(tmp_path / "src")
    with pytest.raises(Damaged):
        remote.publish(src, built, Lossy(tmp_path / "b"), catalog, "p")
    assert catalog.get("d", "v1") is None


def test_republishing_is_a_no_op(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    first = remote.publish(src, built, remote.DirBlobs(tmp_path / "b"), catalog, "p")
    flaky = Flaky(tmp_path / "other", die_at=1)  # would raise on any upload
    assert remote.publish(src, built, flaky, catalog, "p") == first
    assert flaky.puts == 0


def test_a_different_manifest_under_the_same_name_is_refused(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    blobs = remote.DirBlobs(tmp_path / "bucket")
    remote.publish(src, built, blobs, catalog, "p")
    other, other_built = make_version(tmp_path / "other", payload=b"z")
    with pytest.raises(Published):
        remote.publish(other, other_built, blobs, catalog, "p")
    assert (tmp_path / "bucket" / "p/d/v1/a.bin").read_bytes() == b"a" * 100


def test_the_manifest_given_must_be_the_one_on_disk(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    _, other = make_version(tmp_path / "x", payload=b"q")
    with pytest.raises(Damaged):
        remote.publish(src, other, remote.DirBlobs(tmp_path / "b"), catalog, "p")


def test_fetch_refuses_unknown_retired_and_existing(tmp_path: Path, catalog) -> None:
    src, built = make_version(tmp_path / "src")
    blobs = remote.DirBlobs(tmp_path / "bucket")
    with pytest.raises(StoreError):
        remote.fetch("d", "v1", catalog, blobs, tmp_path / "o")
    remote.publish(src, built, blobs, catalog, "p")
    with pytest.raises(Published):
        remote.fetch("d", "v1", catalog, blobs, src)
    catalog.retire("d", "v1")
    with pytest.raises(StoreError):
        remote.fetch("d", "v1", catalog, blobs, tmp_path / "o")


def test_dir_blobs_refuses_keys_that_escape(tmp_path: Path) -> None:
    with pytest.raises(StoreError):
        remote.DirBlobs(tmp_path).exists("../x")


def test_s3_from_env_names_what_is_missing_never_values() -> None:
    with pytest.raises(StoreError) as e:
        S3Blobs.from_env({"R2_SECRET_ACCESS_KEY": "hush"})
    assert "hush" not in str(e.value) and "R2_ACCESS_KEY_ID" in str(e.value)


@pytest.mark.skipif(
    not os.environ.get("VIBES_STORE_TEST_R2"), reason="live R2: set VIBES_STORE_TEST_R2=<prefix>"
)
def test_live_s3_round_trip(tmp_path: Path, catalog) -> None:
    """Opt-in: an existing development bucket from the environment; writes only under the prefix
    named, creates no bucket."""
    blobs = S3Blobs.from_env(os.environ)
    prefix = os.environ["VIBES_STORE_TEST_R2"]
    src, built = make_version(tmp_path / "src", version=f"live-{os.getpid()}")
    remote.publish(src, built, blobs, catalog, prefix)
    remote.fetch("d", built.version, catalog, blobs, tmp_path / "out")
    assert (tmp_path / "out" / "a.bin").read_bytes() == (src / "a.bin").read_bytes()
