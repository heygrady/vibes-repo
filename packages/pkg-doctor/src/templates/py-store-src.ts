/**
 * The Python sources of a `py-store`, as text with `@module@`, `@leaf@` and `@name@` filled in by
 * `py-store.ts`. The reader (`reader.py`) is a template copy
 * of stock-vibes market-store's `scan.py` (py-store-design.md, decision 2).
 */

const DATASETS = String.raw`"""The customer contract: the datasets this store serves and their schemas (docs/datasets.md).

Each dataset has an Arrow schema and the schema versions the reader knows, newest last. A read
refuses a version it does not know (SchemaUnknown). Put event_at (when it happened) and
available_at (when it could have been known) first when the data is read as of a time. The toy
dataset is a placeholder: replace it with this store's own.
"""

import pyarrow as pa

READINGS = "readings"

SCHEMAS: dict[str, pa.Schema] = {
    READINGS: pa.schema(
        [
            pa.field("event_at", pa.timestamp("us", tz="UTC")),
            pa.field("available_at", pa.timestamp("us", tz="UTC")),
            pa.field("key", pa.string()),
            pa.field("value", pa.float64()),
        ]
    ),
}

# The schema versions the reader knows for each dataset, newest last. Add one when a schema
# changes in a way readers must know about; a source's product records the version it writes.
SCHEMA_VERSIONS: dict[str, tuple[str, ...]] = {READINGS: ("1",)}
`;

const PRODUCTS = String.raw`"""The contract with sources: a source declares each dataset it provides as a Product and hands it
to the store. The store refuses a write that does not meet the product, and records the product's
version as the manifest's schema_version (docs/datasets.md). A product must carry every column of
the customer contract in datasets.py with the identical type; it may carry more.
"""

from dataclasses import dataclass, field

import pyarrow as pa
from vibes_store import StoreError

from @module@.datasets import SCHEMA_VERSIONS, SCHEMAS


class ProductRefused(StoreError, ValueError):
    """A product that does not meet the contract, or a write that does not meet its product."""


@dataclass(frozen=True)
class Product:
    """A dataset as a source provides it. Bump version when the schema changes. package is the
    source's distribution name: manifests record it as code.package."""

    dataset: str
    schema: pa.Schema
    version: str = "1"
    package: str = field(kw_only=True)


def schema_problem(declared: pa.Schema, schema: pa.Schema) -> str | None:
    """Why schema does not meet declared, or None if it does: every declared field is present
    with the identical type (timezone included). Order, metadata and extra columns are ignored."""
    problems = []
    for want in declared:
        index = schema.get_field_index(want.name)
        if index < 0:
            problems.append(f"{want.name} is missing")
        elif schema.field(index).type != want.type:
            problems.append(f"{want.name} is {schema.field(index).type}, declared {want.type}")
    return "; ".join(problems) or None


def check_product(product: Product) -> None:
    """Refuse a product for an undeclared dataset, an unknown version, or a schema that lacks a
    contract column or has it with another type."""
    if product.dataset not in SCHEMAS:
        raise ProductRefused(f"{product.dataset!r} is not a dataset of this store")
    if product.version not in SCHEMA_VERSIONS[product.dataset]:
        raise ProductRefused(f"{product.dataset} has no schema version {product.version!r}")
    problem = schema_problem(SCHEMAS[product.dataset], product.schema)
    if problem:
        raise ProductRefused(f"{product.package} does not fulfil {product.dataset}: {problem}")


def check_table(product: Product, table: pa.Table) -> None:
    """Refuse a table that does not meet its product (a write is never half checked)."""
    problem = schema_problem(product.schema, table.schema)
    if problem:
        raise ProductRefused(f"a {product.dataset} table does not meet its product: {problem}")
`;

const TOY = String.raw`"""A stand-in source: it declares its product and makes sample rows. Replace it with the real
source packages (they build their own Products and hand them to the store); delete this file."""

from datetime import UTC, datetime, timedelta

import pyarrow as pa

from @module@.datasets import READINGS, SCHEMAS
from @module@.products import Product

PRODUCT = Product(READINGS, SCHEMAS[READINGS], "1", package="@name@")
PRODUCTS = {PRODUCT.dataset: PRODUCT}


def sample() -> pa.Table:
    """Three readings, an hour apart, each known an hour after it happened."""
    start = datetime(2026, 1, 5, 14, tzinfo=UTC)
    rows = [
        {
            "event_at": start + timedelta(hours=n),
            "available_at": start + timedelta(hours=n + 1),
            "key": "a" if n < 2 else "b",
            "value": 1.5 * (n + 1),
        }
        for n in range(3)
    ]
    return pa.Table.from_pylist(rows, schema=SCHEMAS[READINGS])
`;

const CATALOG = String.raw`"""The catalog: which versions exist, one row each, written last and never rewritten. It is the
library's SQLiteCatalog in this store's own SQLite file; it sits behind the Catalog protocol, so
swapping to Postgres or a domain table changes this file only (docs/overview.md)."""

import sqlite3
from pathlib import Path

from vibes_store import SQLiteCatalog


def open_catalog(path: Path) -> tuple[sqlite3.Connection, SQLiteCatalog]:
    """The connection (autocommit, WAL, so readers see a write when it lands) and the catalog."""
    conn = sqlite3.connect(path, isolation_level=None)
    conn.execute("pragma journal_mode = wal")
    return conn, SQLiteCatalog(conn)
`;

const INIT = String.raw`"""@leaf@: @desc@ Customers import from here and never open the store's files.

open_store() is the only way in; the Store it returns reads datasets (docs/reader.md). The
datasets and their schemas are in docs/datasets.md.
"""

from @module@.datasets import READINGS, SCHEMA_VERSIONS, SCHEMAS
from @module@.products import Product, ProductRefused
from @module@.reader import EVERYTHING, Rows
from @module@.store import Holding, NoVersion, Report, Store, default_root, open_store

__all__ = [
    "EVERYTHING",
    "READINGS",
    "SCHEMAS",
    "SCHEMA_VERSIONS",
    "Holding",
    "NoVersion",
    "Product",
    "ProductRefused",
    "Report",
    "Rows",
    "Store",
    "default_root",
    "open_store",
]
`;

export const SOURCES: Record<string, string> = {
  "__init__.py": INIT,
  "datasets.py": DATASETS,
  "products.py": PRODUCTS,
  "toy.py": TOY,
  "catalog.py": CATALOG,
};
