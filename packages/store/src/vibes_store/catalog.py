"""The catalog: one row per published version, written last, never rewritten. It lives where its
readers are (the skill's `moving.md`): a SQLite table in a one-machine store, Postgres when
shared. Every backend keeps the version's manifest, so a one-file version needs no sidecar."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from typing import Literal, Protocol

from vibes_store import manifest as m
from vibes_store.errors import Published, StoreError

State = Literal["published", "retired"]


@dataclass(frozen=True)
class Entry:
    manifest: m.Manifest
    manifest_sha256: str  # the sha of the manifest's bytes (`Manifest.to_bytes`)
    location: str  # where the files are: a path under the store's root, an object key
    state: State = "published"
    published_at: str = ""

    @property
    def key(self) -> tuple[str, str]:
        return self.manifest.dataset, self.manifest.version


class Catalog(Protocol):
    def register(self, entry: Entry) -> None:
        """Record a published version. The same entry again is a no-op; a different one for the
        same dataset and version raises `Published`."""
        ...

    def get(self, dataset: str, version: str) -> Entry | None: ...

    def versions(self, dataset: str) -> list[Entry]:
        """Every version of `dataset`, oldest first."""
        ...

    def retire(self, dataset: str, version: str) -> None:
        """Mark a version retired: its row stays (history), readers stop resolving to it."""
        ...


SCHEMA = """
CREATE TABLE IF NOT EXISTS {table} (
  dataset TEXT NOT NULL,
  version TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  manifest TEXT NOT NULL,
  location TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'published',
  published_at TEXT NOT NULL,
  PRIMARY KEY (dataset, version)
)
"""


class SQLiteCatalog:
    """The catalog as a table in a store's SQLite file. Writes commit in the caller's connection,
    so a store can register a version in the same transaction as the rows it describes."""

    def __init__(self, conn: sqlite3.Connection, table: str = "store_catalog") -> None:
        if not table.isidentifier():
            raise StoreError(f"bad table name {table!r}")
        self.conn, self.table = conn, table
        conn.execute(SCHEMA.format(table=table))

    def register(self, entry: Entry) -> None:
        found = self.get(*entry.key)
        if found is not None:
            if found.manifest_sha256 != entry.manifest_sha256 or found.location != entry.location:
                raise Published(f"{entry.key} is already published with a different manifest")
            return
        mf = entry.manifest
        self.conn.execute(
            f"INSERT INTO {self.table} VALUES (?, ?, ?, ?, ?, ?, ?, ?)",  # noqa: S608 - checked name
            (
                mf.dataset,
                mf.version,
                mf.schema_version,
                entry.manifest_sha256,
                mf.to_bytes().decode(),
                entry.location,
                entry.state,
                entry.published_at or m.now(),
            ),  # fmt: skip
        )

    def _entry(self, row: tuple) -> Entry:
        _, _, _, sha, text, location, state, published_at = row
        return Entry(m.Manifest.from_dict(json.loads(text)), sha, location, state, published_at)

    def get(self, dataset: str, version: str) -> Entry | None:
        row = self.conn.execute(
            f"SELECT * FROM {self.table} WHERE dataset = ? AND version = ?",  # noqa: S608
            (dataset, version),
        ).fetchone()
        return None if row is None else self._entry(row)

    def versions(self, dataset: str) -> list[Entry]:
        rows = self.conn.execute(
            f"SELECT * FROM {self.table} WHERE dataset = ? ORDER BY published_at, version",  # noqa: S608
            (dataset,),
        ).fetchall()
        return [self._entry(r) for r in rows]

    def retire(self, dataset: str, version: str) -> None:
        if self.get(dataset, version) is None:
            raise StoreError(f"{(dataset, version)} is not in the catalog")
        self.conn.execute(
            f"UPDATE {self.table} SET state = 'retired' WHERE dataset = ? AND version = ?",  # noqa: S608
            (dataset, version),
        )
