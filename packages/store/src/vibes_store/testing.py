"""The conformance suite: what every store's catalog and versions must do. A store's own tests
call these with its backend, so being on policy is checked, not remembered:

    def test_catalog_conforms(tmp_path):
        conformance.catalog(lambda: MyStore(tmp_path).catalog)
"""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from vibes_store import manifest as m
from vibes_store.catalog import Catalog, Entry
from vibes_store.errors import Damaged, Published
from vibes_store.names import Pin
from vibes_store.version import check_version, copy_version, write_version


def sample(dataset: str = "conformance", version: str = "v1") -> m.Manifest:
    return m.Manifest(
        dataset=dataset,
        version=version,
        schema_version="1",
        code=m.Code("vibes-store", "conformance"),
        files=(m.FileEntry("part.bin", "0" * 64, 1),),
        created_at="2026-01-01T00:00:00Z",
    )


def catalog(make: Callable[[], Catalog]) -> None:
    """A catalog registers once, refuses a different manifest for a published version, keeps the
    manifest whole, lists versions, retires without forgetting, and backs a pin."""
    cat = make()
    first = sample()
    entry = Entry(first, "a" * 64, "conformance/v1")
    cat.register(entry)
    cat.register(entry)  # the same again is a no-op
    try:
        cat.register(Entry(first, "b" * 64, "conformance/v1"))
    except Published:
        pass
    else:
        raise AssertionError("a different manifest for a published version was accepted")
    found = cat.get("conformance", "v1")
    assert found is not None and found.manifest == first, "the manifest did not round-trip"
    assert cat.get("conformance", "v2") is None
    cat.register(Entry(sample(version="v2"), "c" * 64, "conformance/v2"))
    assert [e.manifest.version for e in cat.versions("conformance")] == ["v1", "v2"]
    pin = Pin()
    pin.record("conformance", "v1", "a" * 64)
    pin.check(cat)
    cat.retire("conformance", "v1")
    retired = cat.get("conformance", "v1")
    assert retired is not None and retired.state == "retired", "a retired version was forgotten"


def versions(root: Path) -> None:
    """A version is written whole or not at all, is never rewritten, says when it is damaged, and
    copies verified."""

    def fill(folder: Path) -> None:
        (folder / "parts").mkdir()
        (folder / "parts" / "a.bin").write_bytes(b"a")

    def write() -> tuple[m.Manifest, str]:
        code = m.Code("vibes-store", "conformance")
        return write_version(
            root / "v1", fill, dataset="conformance", version="v1", schema_version="1", code=code
        )

    built, sha = write()
    assert [f.path for f in built.files] == ["parts/a.bin"]
    assert check_version(root / "v1", sha) == built
    try:
        write()
    except Published:
        pass
    else:
        raise AssertionError("a published version was rewritten")
    copy_version(root / "v1", root / "copy")
    (root / "copy" / "parts" / "a.bin").write_bytes(b"b")
    try:
        check_version(root / "copy")
    except Damaged:
        pass
    else:
        raise AssertionError("a damaged version passed its check")
