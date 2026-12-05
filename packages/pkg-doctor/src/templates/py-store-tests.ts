/** The tests of a `py-store` (placeholders: `py-store-src.ts`). Each mirrors a src module. */

const CONFTEST = String.raw`import pytest
from @module@ import open_store
from @module@.cli import app


@pytest.fixture
def store(tmp_path):
    """An empty store in a temp folder."""
    found = open_store(tmp_path / "store")
    yield found
    found.close()


@pytest.fixture
def cli(capsys):
    """Run the CLI in-process; return (exit code, stdout, stderr)."""

    def run(*argv: str) -> tuple[int, str, str]:
        try:
            app(list(argv))
            code = 0
        except SystemExit as done:
            code = int(done.code or 0)
        out = capsys.readouterr()
        return code, out.out, out.err

    return run
`;

const PRODUCTS = String.raw`"""A product meets the customer contract or is refused (docs/datasets.md)."""

import pyarrow as pa
import pytest
from @module@.datasets import READINGS, SCHEMAS
from @module@.products import Product, ProductRefused, check_product, schema_problem


def test_extra_columns_are_allowed_and_order_is_ignored():
    wider = pa.schema([*reversed(SCHEMAS[READINGS]), pa.field("note", pa.string())])
    assert schema_problem(SCHEMAS[READINGS], wider) is None


def test_a_missing_or_retyped_column_is_named():
    problem = schema_problem(
        SCHEMAS[READINGS],
        pa.schema([pa.field("event_at", pa.timestamp("us")), pa.field("key", pa.string())]),
    )
    assert problem is not None
    assert "event_at is timestamp[us], declared timestamp[us, tz=UTC]" in problem
    assert "value is missing" in problem


def test_a_product_for_another_dataset_or_version_is_refused():
    schema = SCHEMAS[READINGS]
    for product in (
        Product("nope", schema, package="p"),
        Product(READINGS, schema, "9", package="p"),
    ):
        with pytest.raises(ProductRefused):
            check_product(product)
`;

const READER = String.raw`"""A scan returns what reading everything and filtering afterwards would (docs/reader.md)."""

from datetime import UTC, datetime

import pyarrow.parquet as pq
import pytest
from @module@.reader import Rows, scan
from @module@.toy import sample


@pytest.fixture
def files(tmp_path):
    """The sample as one file, and as two files of the same columns."""
    table = sample()
    one = tmp_path / "one.parquet"
    pq.write_table(table, one)
    halves = []
    for n, part in enumerate((table.slice(0, 2), table.slice(2))):
        halves.append(tmp_path / f"part-{n}.parquet")
        pq.write_table(part, halves[-1])
    return [one], halves


def test_only_the_asked_columns_come_back_in_that_order(files):
    for found in files:
        got = scan(found, ["value", "key"])
        assert got.column_names == ["value", "key"]


def test_a_filter_column_need_not_be_returned(files):
    for found in files:
        got = scan(found, ["value"], Rows(where={"key": ["b"]}))
        assert got.to_pylist() == [{"value": 4.5}]


def test_event_between_is_half_open_and_one_file_matches_many(files):
    lo, hi = datetime(2026, 1, 5, 14, tzinfo=UTC), datetime(2026, 1, 5, 16, tzinfo=UTC)
    one, many = (scan(found, None, Rows(event_between=(lo, hi))) for found in files)
    assert one.num_rows == 2
    assert one.equals(many)


def test_a_column_no_file_has_is_left_out_and_no_files_is_an_error(files):
    assert scan(files[0], ["key", "nope"]).column_names == ["key"]
    with pytest.raises(ValueError):
        scan([])
`;

const STORE = String.raw`"""The toy dataset is written as a version and read back; the contract is enforced both ways."""

import pyarrow as pa
import pyarrow.parquet as pq
import pytest
from vibes_store import Code, Entry, Published, SchemaUnknown, check_version, write_version
from @module@.datasets import READINGS
from @module@.products import Product, ProductRefused
from @module@.reader import Rows
from @module@.store import NoVersion, open_store
from @module@.toy import PRODUCT, sample


def test_the_toy_dataset_is_a_whole_version_with_a_manifest_and_a_catalog_row(store):
    entry = store.write(PRODUCT, sample())
    folder = store.root / entry.location
    manifest = check_version(folder, entry.manifest_sha256)
    assert (manifest.dataset, manifest.version, manifest.schema_version) == (READINGS, "v1", "1")
    assert manifest.code.package == PRODUCT.package
    assert [(f.path, f.rows) for f in manifest.files] == [("part-0.parquet", 3)]
    assert store.catalog.get(READINGS, "v1") == entry
    assert store.read(READINGS).equals(sample())


def test_a_version_is_never_rewritten_a_new_write_is_a_new_version(store):
    first = store.write(PRODUCT, sample())
    before = (store.root / first.location / "part-0.parquet").read_bytes()
    second = store.write(PRODUCT, sample())
    assert second.manifest.version == "v2"
    assert (store.root / first.location / "part-0.parquet").read_bytes() == before
    code = Code("t", "unknown")
    with pytest.raises(Published):
        write_version(
            store.root / first.location, lambda _: None,
            dataset=READINGS, version="v1", schema_version="1", code=code,
        )  # fmt: skip
    assert store.read(READINGS, version="v1").num_rows == 3


def test_a_write_that_breaks_its_product_is_refused_and_leaves_nothing(store):
    broken = sample().drop_columns(["value"])
    with pytest.raises(ProductRefused, match="value is missing"):
        store.write(PRODUCT, broken)
    wrong = sample().cast(pa.schema([*sample().schema][:3] + [pa.field("value", pa.string())]))
    with pytest.raises(ProductRefused, match="value is string"):
        store.write(PRODUCT, wrong)
    assert store.catalog.versions(READINGS) == []
    assert not (store.root / "datasets").exists()
    with pytest.raises(NoVersion):
        store.read(READINGS)


def test_a_product_that_breaks_the_contract_is_refused(store):
    thin = Product(READINGS, pa.schema([pa.field("key", pa.string())]), package="p")
    with pytest.raises(ProductRefused):
        store.write(thin, sample().select(["key"]))


def test_a_schema_version_the_reader_does_not_know_is_refused(store):
    folder = store.root / "datasets" / READINGS / "v1"

    def fill(partial):
        pq.write_table(sample(), partial / "part-0.parquet")

    built, sha = write_version(
        folder, fill, dataset=READINGS, version="v1", schema_version="99", code=Code("t", "u")
    )
    store.catalog.register(Entry(built, sha, f"datasets/{READINGS}/v1"))
    with pytest.raises(SchemaUnknown, match="'99'"):
        store.read(READINGS)


def test_a_read_returns_only_the_columns_and_rows_asked_for(store):
    store.write(PRODUCT, sample())
    got = store.read(READINGS, ["key", "value"], Rows(where={"key": ["a"]}))
    assert got.column_names == ["key", "value"]
    assert got.to_pylist() == [{"key": "a", "value": 1.5}, {"key": "a", "value": 3.0}]


def test_verify_finds_a_damaged_file_and_status_counts_what_is_held(store):
    entry = store.write(PRODUCT, sample())
    assert store.verify().damaged == []
    held = store.status()[0]
    assert (held.versions, held.files, held.rows) == (1, 1, 3)
    (store.root / entry.location / "part-0.parquet").write_bytes(b"damaged")
    report = store.verify()
    assert report.checked == 1
    assert "readings v1" in report.damaged[0]


def test_open_store_without_create_refuses_a_missing_store(tmp_path):
    with pytest.raises(FileNotFoundError):
        open_store(tmp_path / "none", create=False)
    assert not (tmp_path / "none").exists()
`;

const CONFORMANCE = String.raw`"""The library's conformance suite, run on this store's catalog and version writer."""

from pathlib import Path

from vibes_store import testing
from @module@.catalog import open_catalog


def test_the_catalog_conforms():
    conn, catalog = open_catalog(Path(":memory:"))
    testing.catalog(lambda: catalog)
    conn.close()


def test_versions_are_written_whole_never_rewritten_and_copied_verified(tmp_path):
    testing.versions(tmp_path)
`;

export const TESTS: Record<string, string> = {
  "conftest.py": CONFTEST,
  "test_products.py": PRODUCTS,
  "test_reader.py": READER,
  "test_store.py": STORE,
  "test_conformance.py": CONFORMANCE,
};
