"""Names and pins. A name (`current`, `next`) points at one version and moves with a reason; a
reader resolves it once and pins the version it got (the skill's `datasets.md`, "Versions and
names"). A name in a query is a bug; a pin is what a run records."""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator, Mapping
from dataclasses import dataclass, field

from vibes_store import manifest as m
from vibes_store.catalog import Catalog
from vibes_store.errors import PinMissing, StoreError

SCHEMA = """
CREATE TABLE IF NOT EXISTS {table} (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset TEXT NOT NULL,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  since TEXT NOT NULL,
  reason TEXT NOT NULL
)
"""


@dataclass(frozen=True)
class Move:
    dataset: str
    name: str
    version: str
    since: str
    reason: str


class SQLiteNames:
    """Names as history rows in a store's SQLite file: the newest row is where a name points, so
    a rollback is the same move back."""

    def __init__(
        self, conn: sqlite3.Connection, catalog: Catalog, table: str = "store_names"
    ) -> None:
        if not table.isidentifier():
            raise StoreError(f"bad table name {table!r}")
        self.conn, self.catalog, self.table = conn, catalog, table
        conn.execute(SCHEMA.format(table=table))

    def point(self, dataset: str, name: str, version: str, reason: str) -> Move:
        """Move `name` to a published version. A version id is never a name."""
        entry = self.catalog.get(dataset, version)
        if entry is None or entry.state != "published":
            raise StoreError(f"{dataset} {version} is not a published version")
        if self.catalog.get(dataset, name) is not None:
            raise StoreError(f"{name!r} is a version id of {dataset}; names are separate")
        if not reason:
            raise StoreError("a move needs its reason")
        move = Move(dataset, name, version, m.now(), reason)
        self.conn.execute(
            f"INSERT INTO {self.table} (dataset, name, version, since, reason) "  # noqa: S608
            "VALUES (?, ?, ?, ?, ?)",
            (move.dataset, move.name, move.version, move.since, move.reason),
        )
        return move

    def history(self, dataset: str, name: str) -> list[Move]:
        rows = self.conn.execute(
            f"SELECT dataset, name, version, since, reason FROM {self.table} "  # noqa: S608
            "WHERE dataset = ? AND name = ? ORDER BY id",
            (dataset, name),
        ).fetchall()
        return [Move(*r) for r in rows]

    def resolve(self, dataset: str, name: str) -> str:
        moves = self.history(dataset, name)
        if not moves:
            raise StoreError(f"{dataset} has no name {name!r}")
        return moves[-1].version


@dataclass
class Pin:
    """The versions a run read: (dataset, version) to the manifest sha it had. Two shas for one
    version is an error; `check` proves the catalog still holds exactly these."""

    read: dict[tuple[str, str], str] = field(default_factory=dict)

    def record(self, dataset: str, version: str, manifest_sha256: str) -> None:
        key = (dataset, version)
        if self.read.get(key, manifest_sha256) != manifest_sha256:
            raise PinMissing(f"{key} was read with two different manifests")
        self.read[key] = manifest_sha256

    def check(self, catalog: Catalog) -> None:
        for (dataset, version), sha in self.read.items():
            entry = catalog.get(dataset, version)
            if entry is None or entry.manifest_sha256 != sha:
                raise PinMissing(f"{dataset} {version} is not in the catalog as pinned")

    def __iter__(self) -> Iterator[tuple[tuple[str, str], str]]:
        return iter(sorted(self.read.items()))

    def to_dict(self) -> dict[str, dict[str, str]]:
        out: dict[str, dict[str, str]] = {}
        for (dataset, version), sha in self:
            out.setdefault(dataset, {})[version] = sha
        return out

    @classmethod
    def from_dict(cls, data: Mapping[str, Mapping[str, str]]) -> Pin:
        pin = cls()
        for dataset, versions in data.items():
            for version, sha in versions.items():
                pin.record(dataset, version, sha)
        return pin
