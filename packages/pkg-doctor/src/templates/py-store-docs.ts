/**
 * The docs of a `py-store` (placeholders: `py-store-src.ts`; a section sign stands for a
 * backtick). The measurements in `reader.md` are market-store's, labelled as such.
 */

const OVERVIEW = String.raw`# @leaf@

@desc@ A store is the repository pattern for data: this package owns the data and gives its
customers a read API; nothing else opens its files (the §vibes-store§ skill, "Stores and sources").

## The two contracts

- **With its customers** ([datasets.md](datasets.md)): the datasets it serves, their Arrow
  schemas and schema versions, and the read API (§open_store()§, [reader.md](reader.md)). A read
  refuses a schema version it does not know. Customers never get a path.
- **With its sources** (§products.py§): a source declares each dataset it provides as a
  §Product§ (dataset, schema, version, package). A write that does not meet its product is
  refused before anything is written; the product's version is recorded as the manifest's
  §schema_version§.

## What is here

| Part                | What it does                                                                      |
| ------------------- | --------------------------------------------------------------------------------- |
| §datasets.py§       | the customer contract: schemas and the versions the reader knows                  |
| §products.py§       | the source contract: §Product§, §check_product§, §schema_problem§                 |
| §toy.py§            | a stand-in source with sample rows: replace it, then delete it                    |
| §store.py§          | §Store§: write, read, verify, status, over the library's parts                    |
| §reader.py§         | §scan§: columns and row filters pushed into the Parquet read                      |
| §catalog.py§        | the catalog backend                                                               |
| §cli.py§, §commands/§ | §status§, §verify§, §publish§ ([run.md](run.md))                                |

A version is written whole by §vibes_store.write_version§ (a §.partial§ folder, described,
verified, renamed), with a §manifest.json§ beside its files; the catalog row is written last, so a
reader never sees a version whose files are missing. A published version is never changed: a fix
is a new version. The library does the writing, so this package never writes files itself.

On disk, under the store's root (default §.local/data/@leaf@§): §@leaf@.sqlite§ (the catalog) and
§datasets/<dataset>/<version>/§.

## The catalog: SQLite, and when to swap

The catalog is the library's §SQLiteCatalog§ in this store's own SQLite file, because one machine
with a small registry is the common start. It sits behind the library's §Catalog§ protocol, so
swapping is a change to §catalog.py§ and nothing else. Swap when:

- **Postgres** (§vibes_store.PostgresCatalog§, §postgres§ extra): the registry is shared across
  people or machines (a data workbench's market-store began here). Written only by this package.
- **A domain table behind the protocol**: readers query by domain columns (vendor, underlying,
  block) and a measured query needs them. The library's table keeps the whole manifest anyway,
  so choose this only on evidence.

## The boundary

§tests/test_boundary.py§ scans the repo's Python and fails when code outside this package names
the store's catalog file or folder. It is a text heuristic, a place to look. A reviewed exception
carries §# @leaf@: direct (the reason)§ on the line. Code in other languages is not scanned.

## Not here, on purpose

Names (§current§, §next§), pins, a remote tier (R2 or Hugging Face), a fetch log, §migrate§,
§backfill§, §retire§ and §checkout§. Each was needed by one store; add them when this one needs
one (the §vibes-store§ skill, §moving.md§).

## Inventory

A new dataset adds a row to the repo's §docs/storage.md§ Datasets table (§pkg-doctor new§ prints
the text for the first).
`;

const DATASETS = String.raw`# Datasets

The customer contract is §datasets.py§: one Arrow schema per dataset and the schema versions the
reader knows (newest last). The tests check it: §tests/test_products.py§ (what meets a product),
§tests/test_store.py§ (a write and a read, a refused write, an unknown schema version).

## readings (the toy dataset: replace it)

| Column         | Type             | Meaning                                  |
| -------------- | ---------------- | ---------------------------------------- |
| §event_at§     | timestamp us UTC | when it happened (the sort key)          |
| §available_at§ | timestamp us UTC | when it could have been known            |
| §key§          | string           | what was read                            |
| §value§        | float64          | the reading                              |

Schema version §1§. Source: §toy.py§ (§@name@§), the only one.

## Rules

- **As-of columns first**: §event_at§ and §available_at§, both required, where the data is read
  as of a time (a replay, a backtest, a model). The reader's §event_between§ filters §event_at§.
- **A schema change is a new schema version**: add it to §SCHEMA_VERSIONS§, bump the product's
  version. A version is never rewritten; a fix is a new version.
- **A product may carry more columns** than the contract; the store keeps them. It may not omit
  or retype a contract column (§schema_problem§: identical type, timezone included).
- **Files**: Parquet, zstd, sorted by §event_at§, few large files; no partition columns until a
  reading pattern needs them (then a decision per dataset, not a default).
- **Which source owns which product**: one row per source here as sources arrive.
`;

const READER = String.raw`# The reader

A read takes the columns and rows it needs and pushes both into the Parquet read (§reader.py§):

§§§python
store = open_store(root)
store.read("readings", ["event_at", "value"], Rows(where={"key": ["a"]}))
§§§

- **Which file is read** is decided by the catalog: the newest published version's manifest lists
  the files. The reader never globs a folder, and never across versions.
- **Columns** default to all; ask for what you use. A column a file lacks is null in the result;
  one no file has is left out. **Rows**: §Rows(event_between=(lo, hi))§ is half open on §event_at§
  (UTC datetimes); §Rows(where={column: [values]})§ keeps the listed values (one is equality, an
  empty list keeps nothing). A filter column need not be among the returned columns.
- **Order** is the files' order, then each file's own.
- **A schema version the reader does not know** raises §SchemaUnknown§, never a guess.
- **Big results**: §scan§ returns an Arrow table; add a record-batch stream when a read outgrows
  memory.

## DuckDB or pyarrow

§scan§ picks by the number of files: one file through §pq.read_table(columns=, filters=)§, several
through DuckDB §read_parquet([files], union_by_name=true)§ with the projection and §WHERE§ pushed
down, in stated order (DuckDB reads in parallel). The split is a measurement, not a habit.
Stock-vibes' market-store measured it on its data (warm, 2026-12-04, medians): one block, 0.3 to
0.9 ms pyarrow against 4 to 6 ms DuckDB; 52 blocks with five contracts, 13.6 ms DuckDB against
37.6 ms pyarrow per file and concatenate; an unfiltered whole-year read of its largest dataset
was faster through pyarrow (29 ms against 66 ms). **Re-measure if your files are different**
(size, row groups, how many); a different split needs a measurement written here.

§reader.py§ is a template copy of market-store's §scan.py§. When the library has a reader, delete
the copy and import it.
`;

const RUN = String.raw`# Running @leaf@

§uv run @leaf@ <command> [options]§. §--help§ lists the commands, §<command> --help§ the options,
§--version§ prints the package version. Python CLIs here run through §uv run§.

| Flag       | Commands                    | Meaning                                                  |
| ---------- | --------------------------- | -------------------------------------------------------- |
| §--root§   | all                         | The store's folder (default §.local/data/@leaf@§)        |
| §--source§ | §publish§                   | A Parquet file to publish (default: the toy sample rows) |
| §--json§   | all                         | One JSON document on stdout                              |

Results go to stdout, messages to stderr as §@leaf@: ...§. Exit codes: 0 ok, 1 failure, 2 usage
(an unknown command or flag, a bad or missing value).

- **status**: published versions, files, bytes and rows per dataset, from the catalog. Always
  exits 0; a missing store is one stderr line and nothing held. It reports against no threshold:
  the budget is the number in the repo's §docs/storage.md§.
- **verify**: every published version against its manifest and the catalog's sha256, read only.
  Exit 1 if any version is damaged, or there is no store.
- **publish [dataset]**: writes the next version of a dataset through the store: checked against
  its product, written whole, then registered. Explicit, never a side effect of a read. Exit 1
  when the write is refused or the source cannot be read. This store has no remote tier, so
  the version lands in the local store; copying it to the archive, R2 or Hugging Face is the
  add-on (§vibes-store§ skill, §moving.md§: verify the copy, register last).
`;

export const DOCS: Record<string, string> = {
  "overview.md": OVERVIEW,
  "datasets.md": DATASETS,
  "reader.md": READER,
  "run.md": RUN,
};
