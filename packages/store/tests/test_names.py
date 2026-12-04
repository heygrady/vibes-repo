"""docs/names.md: names move with a reason and a history; pins record what a run read."""

import sqlite3

import pytest
from vibes_store import Entry, Pin, PinMissing, SQLiteCatalog, SQLiteNames, StoreError, testing


def store() -> tuple[SQLiteCatalog, SQLiteNames]:
    conn = sqlite3.connect(":memory:")
    cat = SQLiteCatalog(conn)
    for v in ("v1", "v2"):
        cat.register(Entry(testing.sample_manifest(version=v), v * 32, v))
    return cat, SQLiteNames(conn, cat)


def test_a_name_moves_and_rolls_back() -> None:
    _, names = store()
    names.point("conformance", "current", "v1", "first build")
    names.point("conformance", "current", "v2", "promoted")
    assert names.resolve("conformance", "current") == "v2"
    names.point("conformance", "current", "v1", "rollback: v2 failed its audit")
    assert names.resolve("conformance", "current") == "v1"
    assert [m.version for m in names.history("conformance", "current")] == ["v1", "v2", "v1"]


@pytest.mark.parametrize(
    ("name", "version", "reason"),
    [("current", "v9", "x"), ("v1", "v2", "x"), ("current", "v1", "")],
)
def test_bad_moves_are_refused(name: str, version: str, reason: str) -> None:
    _, names = store()
    with pytest.raises(StoreError):
        names.point("conformance", name, version, reason)


def test_retired_versions_cannot_be_named_and_unknown_names_raise() -> None:
    cat, names = store()
    cat.retire("conformance", "v1")
    with pytest.raises(StoreError):
        names.point("conformance", "current", "v1", "x")
    with pytest.raises(StoreError):
        names.resolve("conformance", "next")


def test_a_pin_round_trips_and_checks() -> None:
    cat, _ = store()
    pin = Pin()
    pin.record("conformance", "v1", "v1" * 32)
    with pytest.raises(PinMissing):
        pin.record("conformance", "v1", "z" * 64)
    assert Pin.from_dict(pin.to_dict()).read == pin.read
    pin.check(cat)
    pin.record("conformance", "v3", "v3" * 32)
    with pytest.raises(PinMissing):
        pin.check(cat)
