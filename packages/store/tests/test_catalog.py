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
    cat.register(Entry(testing.sample_manifest(), "a" * 64, "x"))
    conn.rollback()  # the store's own write failed: the row goes with it
    assert cat.get("conformance", "v1") is None


def test_a_moved_location_is_a_different_entry() -> None:
    cat = SQLiteCatalog(sqlite3.connect(":memory:"))
    cat.register(Entry(testing.sample_manifest(), "a" * 64, "x"))
    with pytest.raises(Published):
        cat.register(Entry(testing.sample_manifest(), "a" * 64, "y"))


def test_bad_table_names_and_unknown_retires_are_refused() -> None:
    with pytest.raises(StoreError):
        SQLiteCatalog(sqlite3.connect(":memory:"), table="x; drop")
    with pytest.raises(StoreError):
        SQLiteCatalog(sqlite3.connect(":memory:")).retire("d", "v")


def test_a_store_keyed_by_its_domain_passes_its_own_samples() -> None:
    def sample(n: int):
        return testing.sample_manifest(dataset="daily-bars", version=f"yfinance/VIX/2024-W0{n}@ab")

    testing.catalog(lambda: SQLiteCatalog(sqlite3.connect(":memory:")), sample)
