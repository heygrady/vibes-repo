"""docs/catalog.md: one row per version, written last, never rewritten; the conformance suite."""

import sqlite3

import pytest
from vibes_store import Entry, Published, SQLiteCatalog, StoreError, testing


def test_sqlite_catalog_conforms() -> None:
    testing.catalog(lambda: SQLiteCatalog(sqlite3.connect(":memory:")))


def test_registers_in_the_callers_transaction() -> None:
    conn = sqlite3.connect(":memory:")
    cat = SQLiteCatalog(conn)
    conn.commit()
    cat.register(Entry(testing.sample(), "a" * 64, "x"))
    conn.rollback()  # the store's own write failed: the row goes with it
    assert cat.get("conformance", "v1") is None


def test_a_moved_location_is_a_different_entry() -> None:
    cat = SQLiteCatalog(sqlite3.connect(":memory:"))
    cat.register(Entry(testing.sample(), "a" * 64, "x"))
    with pytest.raises(Published):
        cat.register(Entry(testing.sample(), "a" * 64, "y"))


def test_bad_table_names_and_unknown_retires_are_refused() -> None:
    with pytest.raises(StoreError):
        SQLiteCatalog(sqlite3.connect(":memory:"), table="x; drop")
    with pytest.raises(StoreError):
        SQLiteCatalog(sqlite3.connect(":memory:")).retire("d", "v")
