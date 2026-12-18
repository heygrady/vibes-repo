"""The vibes data store policy in code (the `vibes-store` skill): what every repo's store package
shares. The manifest, writing and copying a version, the catalog, names and pins, the errors, and
the conformance suite a store's tests run."""

# `homes` is imported by name (`from vibes_store import homes`), not here: importing it here made
# `python -m vibes_store.homes` warn (RuntimeWarning: found in sys.modules before execution).
from vibes_store import drive, manifest, remote, testing
from vibes_store.catalog import Catalog, Entry, SQLiteCatalog
from vibes_store.catalog_postgres import PostgresCatalog
from vibes_store.errors import (
    Damaged,
    ManifestError,
    PinMissing,
    Published,
    SchemaUnknown,
    StoreError,
)
from vibes_store.manifest import Code, FileEntry, Input, Manifest
from vibes_store.names import Move, Pin, SQLiteNames
from vibes_store.version import check_version, copy_version, write_version

__all__ = [
    "Catalog",
    "Code",
    "Damaged",
    "Entry",
    "FileEntry",
    "Input",
    "Manifest",
    "ManifestError",
    "Move",
    "Pin",
    "PinMissing",
    "PostgresCatalog",
    "Published",
    "SQLiteCatalog",
    "SQLiteNames",
    "SchemaUnknown",
    "StoreError",
    "check_version",
    "copy_version",
    "drive",
    "manifest",
    "remote",
    "testing",
    "write_version",
]
