"""The catalog in Postgres, for a store shared across people or machines (a workbench repo's Neon
registry is the model). Same contract as `SQLiteCatalog`: one row per version, the manifest's
exact bytes kept in it, writes in the caller's connection. Needs the `postgres` extra (psycopg)."""

from __future__ import annotations

import importlib
import json
from typing import Any, LiteralString

from vibes_store import manifest as m
from vibes_store.catalog import Entry
from vibes_store.errors import Published, StoreError

DDL = """
CREATE SCHEMA IF NOT EXISTS {schema};
CREATE TABLE IF NOT EXISTS {table} (
    dataset text NOT NULL,
    version text NOT NULL,
    schema_version text NOT NULL,
    manifest_sha256 text NOT NULL,
    manifest text NOT NULL,
    location text NOT NULL,
    state text NOT NULL DEFAULT 'published',
    published_at timestamptz NOT NULL DEFAULT clock_timestamp(),  -- per row, not per transaction
    PRIMARY KEY (dataset, version)
)
"""
COLUMNS: LiteralString = (
    "dataset, version, schema_version, manifest_sha256, manifest, location, state, published_at"
)


class PostgresCatalog:
    """`conn` is a psycopg connection the store owns (pooled URLs: `prepare_threshold=None`);
    the catalog writes in it, so the store decides when to commit."""

    def __init__(self, conn: Any, schema: str = "store", table: str = "catalog") -> None:
        if not (schema.isidentifier() and table.isidentifier()):
            raise StoreError(f"bad schema or table name {schema!r}.{table!r}")
        self.sql = importlib.import_module("psycopg.sql")
        self.conn = conn
        self.names = {
            "schema": self.sql.Identifier(schema),
            "table": self.sql.Identifier(schema, table),
            "columns": self.sql.SQL(COLUMNS),
        }
        self._run(DDL)

    def _run(self, query: LiteralString, params: tuple[Any, ...] = ()) -> Any:
        return self.conn.execute(self.sql.SQL(query).format(**self.names), params)

    def _entry(self, row: tuple[Any, ...]) -> Entry:
        _, _, _, sha, text, location, state, published_at = row
        when = published_at.isoformat() if hasattr(published_at, "isoformat") else published_at
        return Entry(m.Manifest.from_dict(json.loads(text)), sha, location, state, when)

    def register(self, entry: Entry) -> None:
        mf = entry.manifest
        inserted = self._run(
            "INSERT INTO {table} (dataset, version, schema_version, manifest_sha256, manifest,"
            " location, state) VALUES (%s, %s, %s, %s, %s, %s, %s)"
            " ON CONFLICT (dataset, version) DO NOTHING RETURNING dataset",
            (
                mf.dataset,
                mf.version,
                mf.schema_version,
                entry.manifest_sha256,
                mf.to_bytes().decode(),
                entry.location,
                entry.state,
            ),  # fmt: skip
        ).fetchone()
        if inserted is None:
            found = self.get(*entry.key)
            if found is None or (found.manifest_sha256, found.location) != (
                entry.manifest_sha256,
                entry.location,
            ):
                raise Published(f"{entry.key} is already published with a different manifest")

    def get(self, dataset: str, version: str) -> Entry | None:
        row = self._run(
            "SELECT {columns} FROM {table} WHERE dataset = %s AND version = %s",
            (dataset, version),
        ).fetchone()
        return None if row is None else self._entry(row)

    def versions(self, dataset: str) -> list[Entry]:
        rows = self._run(
            "SELECT {columns} FROM {table} WHERE dataset = %s ORDER BY published_at, version",
            (dataset,),
        ).fetchall()
        return [self._entry(r) for r in rows]

    def retire(self, dataset: str, version: str) -> None:
        done = self._run(
            "UPDATE {table} SET state = 'retired' WHERE dataset = %s AND version = %s"
            " RETURNING dataset",
            (dataset, version),
        ).fetchone()
        if done is None:
            raise StoreError(f"{(dataset, version)} is not in the catalog")

    def drop(self) -> None:
        """Tests only: remove a throwaway schema (never `store`)."""
        if self.names["schema"] == self.sql.Identifier("store"):
            raise StoreError("refusing to drop the real catalog schema")
        self._run("DROP SCHEMA IF EXISTS {schema} CASCADE")
