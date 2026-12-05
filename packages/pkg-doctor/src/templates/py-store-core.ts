/** The reader and the store of a `py-store` (see `py-store-src.ts` for the placeholders). */

/** A template copy of stock-vibes market-store `scan.py`: names generalized, logic unchanged. */
const READER = String.raw`"""Scans: read only what a caller uses from version files the catalog already resolved.

The store decides which files answer a read (the catalog's live version); scan never looks at a
folder. It takes those files, the columns wanted and the rows wanted, and pushes both into the
read, so the rest of a file is never decoded. A scan over many files goes through DuckDB (one
projection and one filter pushed over read_parquet); a single file goes through pyarrow, which
measured faster there (docs/reader.md). A template copy of market-store's scan.py: when the
library has a reader (vibes_store.reader), delete this file and import it."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq


@dataclass(frozen=True)
class Rows:
    """Which rows a scan keeps. event_between is [lo, hi) on event_at (UTC datetimes); where maps
    a column to the values it may take (one value is equality). Both None keeps every row."""

    event_between: tuple[datetime, datetime] | None = None
    where: Mapping[str, Sequence[object]] | None = None

    @property
    def everything(self) -> bool:
        return self.event_between is None and not self.where


EVERYTHING = Rows()


def scan(
    files: Sequence[Path], columns: Sequence[str] | None = None, rows: Rows = EVERYTHING
) -> pa.Table:
    """The rows of files (in the order given) that rows keeps, with columns only (all when None).
    Files may differ in columns: a column a file lacks is null there, and a column no file has is
    left out of the result."""
    if not files:
        raise ValueError("scan needs at least one file")
    if len(files) == 1:
        return _arrow(files[0], columns, rows)
    return _duck(files, columns, rows)


def _filters(rows: Rows) -> list[tuple[str, str, object]]:
    found: list[tuple[str, str, object]] = []
    if rows.event_between is not None:
        lo, hi = rows.event_between
        found += [("event_at", ">=", lo), ("event_at", "<", hi)]
    for name, values in (rows.where or {}).items():
        found.append((name, "in", list(values)))
    return found


def _arrow(path: Path, columns: Sequence[str] | None, rows: Rows) -> pa.Table:
    have = pq.read_schema(path).names
    wanted = None if columns is None else [c for c in columns if c in have]
    filters = _filters(rows)
    return pq.read_table(path, columns=wanted, filters=filters or None)


def _quote(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def _duck(files: Sequence[Path], columns: Sequence[str] | None, rows: Rows) -> pa.Table:
    paths = [str(f) for f in files]
    con = duckdb.connect()
    try:
        con.execute("set TimeZone = 'UTC'")
        source = (
            "read_parquet(?, union_by_name = true, hive_partitioning = false, "
            "filename = true, file_row_number = true)"
        )
        found = con.execute(f"describe select * from {source}", [paths]).fetchall()
        have = [r[0] for r in found if r[0] not in ("filename", "file_row_number")]
        picked = have if columns is None else [c for c in columns if c in have]
        clauses: list[str] = []
        params: list[object] = [paths, paths]
        if rows.event_between is not None:
            clauses.append("event_at >= ? and event_at < ?")
            params += list(rows.event_between)
        for name, values in (rows.where or {}).items():
            holes = ", ".join("?" for _ in values)
            clauses.append(f"{_quote(name)} in ({holes})" if values else "false")
            params += list(values)
        where = f" where {' and '.join(clauses)}" if clauses else ""
        select = ", ".join(_quote(c) for c in picked)
        # DuckDB reads files in parallel and may emit them out of order; the contract is the
        # files' order, then each file's own, so the order is stated, not hoped for.
        sql = (
            f"select {select} from (select *, list_position(?::varchar[], filename) as _file "
            f"from {source}{where}) order by _file, file_row_number"
        )
        return con.execute(sql, params).fetch_arrow_table()
    finally:
        con.close()
`;

const STORE = String.raw`"""The store: writes versions through the library, reads them through the reader, and checks them.

A write is a whole version or nothing (vibes_store.write_version: a .partial folder, described,
verified, renamed), then one catalog row, last. A read resolves the live version's files through
the catalog and hands them to scan. Nothing here opens a path a customer gave; customers get a
Store from open_store() and never a path (docs/overview.md).
"""

from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq
from vibes_store import (
    Code,
    Entry,
    SchemaUnknown,
    StoreError,
    check_version,
    write_version,
)

from @module@.catalog import open_catalog
from @module@.datasets import SCHEMA_VERSIONS, SCHEMAS
from @module@.products import Product, check_product, check_table
from @module@.reader import EVERYTHING, Rows, scan

CATALOG_FILE = "@leaf@.sqlite"
FILE = "part-0.parquet"
SORT = ("event_at",)  # each file is sorted by the read key


class NoVersion(StoreError, LookupError):
    """The dataset has no published version to read."""


@dataclass(frozen=True)
class Holding:
    """What the store holds of one dataset: published versions, their files, bytes and rows."""

    dataset: str
    versions: int
    files: int
    bytes: int
    rows: int


@dataclass(frozen=True)
class Report:
    """The result of verify: versions checked, and one line per damaged one."""

    checked: int = 0
    damaged: list[str] = field(default_factory=list)


def default_root() -> Path:
    """Where the store lives by default, relative to the repo root the process runs in."""
    return Path(".local/data/@leaf@")


class Store:
    """One store on disk: <root>/@leaf@.sqlite (catalog), <root>/datasets/ (versions)."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.conn, self.catalog = open_catalog(root / CATALOG_FILE)

    def close(self) -> None:
        self.conn.close()

    def _live(self, dataset: str) -> list[Entry]:
        return [e for e in self.catalog.versions(dataset) if e.state == "published"]

    def write(self, product: Product, table: pa.Table) -> Entry:
        """Publish table as the next version of product's dataset. Refused (ProductRefused) when
        the product or the table does not meet the contract, before anything is written."""
        check_product(product)
        check_table(product, table)
        version = f"v{len(self.catalog.versions(product.dataset)) + 1}"
        location = f"datasets/{product.dataset}/{version}"
        ordered = table.sort_by([(c, "ascending") for c in SORT])

        def fill(folder: Path) -> None:
            pq.write_table(ordered, folder / FILE, compression="zstd")

        built, sha = write_version(
            self.root / location,
            fill,
            dataset=product.dataset,
            version=version,
            schema_version=product.version,
            code=Code.from_git(product.package, self.root),
            sort=SORT,
        )
        entry = Entry(built, sha, location, published_at=built.created_at)
        self.catalog.register(entry)  # last: a reader never sees a version without its files
        return entry

    def read(
        self,
        dataset: str,
        columns: Sequence[str] | None = None,
        rows: Rows = EVERYTHING,
        *,
        version: str | None = None,
    ) -> pa.Table:
        """The columns and rows asked for, from the newest published version (or version).
        Raises SchemaUnknown for a schema version this reader does not know, NoVersion."""
        if dataset not in SCHEMAS:
            raise NoVersion(f"{dataset!r} is not a dataset of this store")
        live = [e for e in self._live(dataset) if version in (None, e.manifest.version)]
        if not live:
            which = f" {version}" if version else ""
            raise NoVersion(f"{dataset} has no published version{which}")
        entry = live[-1]
        if entry.manifest.schema_version not in SCHEMA_VERSIONS[dataset]:
            raise SchemaUnknown(
                f"{dataset} {entry.manifest.version} has schema_version "
                f"{entry.manifest.schema_version!r}; this reader knows {SCHEMA_VERSIONS[dataset]}"
            )
        files = [self.root / entry.location / f.path for f in entry.manifest.files]
        return scan(files, columns, rows)

    def verify(self) -> Report:
        """Every published version against its manifest and the catalog's sha. Read only."""
        checked, damaged = 0, []
        for dataset in SCHEMAS:
            for entry in self._live(dataset):
                checked += 1
                try:
                    check_version(self.root / entry.location, entry.manifest_sha256)
                except StoreError as error:
                    damaged.append(f"{dataset} {entry.manifest.version}: {error}")
        return Report(checked, damaged)

    def status(self) -> list[Holding]:
        """What the store holds, per dataset, from the catalog (the manifests keep the sizes)."""
        found = []
        for dataset in SCHEMAS:
            files = [f for e in self._live(dataset) for f in e.manifest.files]
            found.append(
                Holding(
                    dataset,
                    len(self._live(dataset)),
                    len(files),
                    sum(f.bytes for f in files),
                    sum(f.rows or 0 for f in files),
                )
            )
        return found


def open_store(root: Path | None = None, *, create: bool = True) -> Store:
    """The store at root (default_root() when None). create=False refuses a missing store, so a
    read-only command never makes one (FileNotFoundError)."""
    base = default_root() if root is None else root
    if not (base / CATALOG_FILE).is_file():
        if not create:
            raise FileNotFoundError(f"no store at {base}")
        base.mkdir(parents=True, exist_ok=True)
    return Store(base)
`;

export const CORE: Record<string, string> = {
  "reader.py": READER,
  "store.py": STORE,
};
