"""docs/manifest.md: written once, deterministic bytes, strict reading, verifying."""

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from vibes_store import Code, FileEntry, Input, Manifest, ManifestError, Published, manifest

BASE = Manifest(
    dataset="daily-bars",
    version="r3",
    schema_version="1.2",
    code=Code("market-store", "abc123"),
    files=(FileEntry("a.parquet", "f" * 64, 10, 5),),
    created_at="2026-12-04T00:00:00Z",
    inputs=(Input("raw", "v1", "e" * 64),),
    sort=("underlying", "day"),
    extra={"kind": "build"},
)


def make(**over: Any) -> Manifest:
    return replace(BASE, **over)


def test_round_trip_and_bytes_are_stable(tmp_path: Path) -> None:
    m = make()
    sha = manifest.write(tmp_path, m)
    assert manifest.read(tmp_path) == m
    assert manifest.is_current(tmp_path)
    assert m.to_bytes() == make().to_bytes()
    assert sha == manifest.sha256_file(tmp_path / "manifest.json")
    data = json.loads((tmp_path / "manifest.json").read_text())
    assert list(data)[:2] == ["manifest", "dataset"] and data["kind"] == "build"


def test_never_rewritten(tmp_path: Path) -> None:
    manifest.write(tmp_path, make())
    with pytest.raises(Published):
        manifest.write(tmp_path, make(version="r4"))
    assert manifest.read(tmp_path).version == "r3"


def test_older_shapes_are_refused_by_name(tmp_path: Path) -> None:
    (tmp_path / "manifest.json").write_text(json.dumps({"build": "x", "files": []}))
    assert not manifest.is_current(tmp_path)
    with pytest.raises(ManifestError, match="not a vibes-store/1"):
        manifest.read(tmp_path)
    data = make().to_dict()
    del data["inputs"]
    (tmp_path / "manifest.json").write_text(json.dumps(data))
    with pytest.raises(ManifestError, match="inputs"):
        manifest.read(tmp_path)


@pytest.mark.parametrize(
    "bad",
    [
        {"version": ""},
        {"extra": {"files": []}},
        {"files": (FileEntry("a", "x", 1), FileEntry("a", "y", 1))},
        {"files": (FileEntry("../a", "x", 1),)},
    ],
)
def test_invalid_manifests_are_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ManifestError):
        make(**bad)


def test_describe_and_verify(tmp_path: Path) -> None:
    (tmp_path / "parts").mkdir()
    (tmp_path / "parts/b.bin").write_bytes(b"bbb")
    (tmp_path / "a.txt").write_bytes(b"a")
    files = manifest.describe(tmp_path, ["parts/b.bin", "a.txt"])
    assert [f.path for f in files] == ["a.txt", "parts/b.bin"]
    assert files[1].bytes == 3 and files[1].rows is None
    m = make(files=files)
    assert manifest.verify(tmp_path, m) == []
    (tmp_path / "parts/b.bin").write_bytes(b"bbc")
    (tmp_path / "a.txt").unlink()
    assert manifest.verify(tmp_path, m) == ["missing: a.txt", "sha256 differs: parts/b.bin"]


def test_parquet_rows(tmp_path: Path) -> None:
    pa = pytest.importorskip("pyarrow")
    pq = pytest.importorskip("pyarrow.parquet")
    pq.write_table(pa.table({"x": [1, 2, 3]}), tmp_path / "t.parquet")
    assert manifest.describe(tmp_path, ["t.parquet"])[0].rows == 3


def test_now_is_utc_z() -> None:
    assert manifest.now().endswith("Z")


def test_file_extras_round_trip_and_cannot_shadow(tmp_path: Path) -> None:
    part = FileEntry("parts/blocks-001.parquet", "f" * 64, 10, 5, {"first_source": "a"})
    m = make(files=(part,))
    manifest.write(tmp_path, m)
    assert manifest.read(tmp_path).files[0].extra == {"first_source": "a"}
    with pytest.raises(ManifestError):
        FileEntry("a", "x", 1, None, {"sha256": "y"})
