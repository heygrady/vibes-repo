"""docs/catalog.md: the Postgres catalog keeps the SQLite one's contract. Runs against a real
database only when VIBES_STORE_TEST_PG names one (a development branch; the test makes and drops
its own schema)."""

import os
import uuid

import pytest
from vibes_store import PostgresCatalog, StoreError, testing

URL = os.environ.get("VIBES_STORE_TEST_PG")


@pytest.mark.skipif(not URL, reason="no VIBES_STORE_TEST_PG database")
def test_postgres_catalog_conforms() -> None:
    psycopg = pytest.importorskip("psycopg")
    conn = psycopg.connect(URL, autocommit=True, prepare_threshold=None)
    schema = f"store_test_{uuid.uuid4().hex[:8]}"
    made: list[PostgresCatalog] = []

    def make() -> PostgresCatalog:
        made.append(PostgresCatalog(conn, schema=schema))
        return made[-1]

    try:
        testing.catalog(make)
    finally:
        if made:
            made[0].drop()
        conn.close()


def test_bad_names_are_refused() -> None:
    with pytest.raises(StoreError):
        PostgresCatalog(object(), schema="x; drop")
