# Design: what `pkg-doctor new py-store` makes

Status: draft for the owner, 2026-12-04. Research, not code. It follows the vibes-store skill
("Stores and sources", "What every dataset gets", "A tool per job"; `datasets.md` "Shape follows
the source"; `moving.md`; `reach.md`), stock-vibes ADR 0019 and 0021, and
[store-package.md](store-package.md) section 7. It does not re-decide any of them. The owner's
test for every line: "Rules that create overkill, useless noise or are simply not scalable or
recommended are bad policy." The template is the repository pattern: one package owns a domain's
data and hands customers a read API; nothing else opens its files.

## Summary

- Three real stores exist: market-store (done), the corpus store in `feeds` (partly), and
  football-scans' block-store. They share a small core: declared datasets with Arrow schemas, a
  version that is minted once with a manifest, a catalog that lists versions, a reader that pushes
  columns and filters down, a CLI with `status`, `verify`, `publish`, and a rule that outsiders
  never open the files.
- Most of that core already lives in the `vibes-store` library. The template wires it up and adds
  the few parts the library cannot own: the dataset and source declarations, the reader skeleton,
  the CLI, the boundary test and the docs.
- The template does not choose a catalog, names, a remote tier, retire, backfill or a fetch log.
  Each of those was needed by one store, and each is a documented add-on, not scaffolding.
- It is small on purpose: roughly 12 files that run and pass on day one (a toy dataset, so the
  conformance tests have something to check), then the owner replaces the toy.
- Four open questions at the end; none blocks building it.

## 1. What the three stores have in common

Evidence is `file:line` in each repo (market-store = `stock-vibes/packages/market-store/src/stock_vibes_market_store`;
corpus = `stock-vibes/packages/feeds/src/stock_vibes_feeds/corpus`; block-store =
`football-scans/packages/block-store/src/block_store`).

| Part | market-store | corpus (feeds) | block-store | Core or domain |
| --- | --- | --- | --- | --- |
| Datasets declared with an Arrow schema and a version | `datasets.py:48` (`SCHEMAS`), `products.py:19` (`Product`) | `schema.py:16-87`, `store.py:38-39` (`SCHEMA_VERSION`, `SCHEMAS`) | `layer_package/spec.py` (schema per table), `schema_version` in `catalog.py:15-22` | **Core** |
| Source declares its product; store checks it on the way in | `products.py:31-53` (`schema_problem`, `check_product`) | adapters in `alpaca.py`, `edgar.py`, `proquest.py` hand tables to `Corpus.write` (`store.py:114`) | none (one internal producer) | **Core** (the check); the sources are domain |
| A version is written whole, then never changed | one file per version, digest names it (`cache.py`) | `write_version` (`store.py:150`) | `layer_package/publish.py:140` | **Core**, via `vibes_store.write_version` |
| Manifest per version | the catalog row (`catalog.py:41-68`, one file) | `MANIFEST` beside the files, library's | `manifest.json` per package | **Core**, library's `Manifest` |
| Catalog of versions | Neon table behind the library `Catalog` (`catalog.py:78-95`) | library `SQLiteCatalog` (`store.py:109`, `_live` 175) | its own `layer_packages` table (`layer_package/catalog.py:1-30`) | **Core** is the interface; the backend is a choice (section 2.4) |
| Retire marks, never deletes | `catalog.py:95` | `_live` filters `state` (`store.py:182`) | `retire.py` with a readers audit gate | **Core** (state), domain (what gets deleted) |
| Reader pushes columns and filters down | `scan.py:36-101` (pyarrow for one file, DuckDB for many; measured, `docs/reader.md`) | partition globs by week and ticker only; whole files are read, no `columns=` (`store.py:190-203`) | `layer_package/reader.py:77,182` (`rows`, `dataset`, `sql`) | **Core**; the corpus is the gap |
| Reader never globs across versions; the catalog says which files | `scan.py:3-7` (the cache resolves files first) | `_live` resolves from the catalog, then globs inside a version (`store.py:175-203`) | `reader.py:137-145` (`_files` from the manifest) | **Core** |
| CLI with `status`, `verify`, `publish` | `cli.py:5-22`, `commands/` | none yet (`python -m stock_vibes_feeds`) | `cli.py:175` (argparse, about 40 commands), `verify` in `reader.py:230` | **Core**: the three; the rest is domain |
| Boundary: outsiders do not open the files | none (no test) | none (ADR 0021 says it; nothing checks it) | `readers_audit.py:1-60` (text scan, accept marker, `--strict`) | **Core** (audit finding in `glide-path-audit.md`, template item 2); market-store and corpus lack it |
| Conformance tests from the library | `tests/test_catalog.py:34,60` | not yet | planned (block-store-adoption.md phase 6) | **Core** |
| Dataset inventory row in `docs/storage.md` | yes (25 rows, `storage.md:27`) | yes (one row) | its own `docs/storage.md` | **Core** |
| Run pins | `pins.py` (`MarketPin`, block to digest) | none | build id is the pin | Domain (key shape differs); library has `Pin` |
| Names (`current`, `next`) | none; "latest closed" | none | `feed_names.py` with history | Domain, needed by one store |
| Remote tier (R2 and registry), fetch log, rate limits, raw archive | `remote_tier.py`, `fetch_log.py`, `rate_limit.py`, `r2.py` | none | `push.py` (checkout, lease) | Domain; sub-stores per ADR 0021 |
| Migrate and backfill | `backfill.py`, `migrate_schema()` | none | manifest burndown (planned) | One-off per store; not template |
| Calendar, keys, ISO-week blocks | `blocks.py`, `keys.py`, `market_time.py` | week and ticker partitions (`store.py:69-100`) | `ids.py`, `units.py` | Domain |

Reading the table: the core is the first ten rows. The last six are real code but each belongs to
one store.

## 2. What the template contains

Each item says who needed it and what it prevents.

### 2.1 Package layout

```
packages/<domain>-store/
  pyproject.toml            deps: vibes-store (git tag pin), pyarrow, cyclopts; duckdb via vibes-store
  README.md  docs/{overview,datasets,reader,run}.md
  src/<module>/
    __init__.py             the public surface: open_store, Store, read functions, errors
    datasets.py             customer contract: one Arrow schema + SCHEMA_VERSION per dataset
    products.py             source contract: Product, check_product (section 2.2)
    store.py                Store: write, publish, read, verify, status over library parts
    reader.py               scan with columns and filters (section 2.5)
    catalog.py              the catalog backend (section 2.4)
    cli.py  commands/{status,verify,publish}.py
  tests/{conftest,test_conformance,test_boundary,test_reader,test_cli}.py
```

Why this shape: it is market-store's layout with the parts every store has (market-store has the
same names: `datasets.py`, `products.py`, `catalog.py`, `scan.py`, `cli.py`, `commands/`). Files stay
well under the 300-line signal; market-store's largest is 268. `code-organization` rules apply as
for any package: flat modules until a folder is earned. It is a uv workspace member like `py-cli`
(`pkg-doctor/src/templates/py-cli.ts` builds the same pieces: `pyproject`, `cli.py`,
`commands/`, a `conftest.py` that runs the CLI in process); `py-store` is `py-cli` plus the
modules above.

### 2.2 The source contract

A `Product(dataset, schema, version, package)` dataclass and `check_product`/`schema_problem`:
every declared column present with the identical type; extra columns allowed
(`products.py:19-53`). A source package builds its `Product`s and hands them to the store; the
store refuses a write that does not meet the product of that source and dataset, and records the
product's version as the manifest's `schema_version`. Evidence: market-store needed it for ADR 0021
(vendors declare products; the check found the 314 legacy-gor blocks that fail). The corpus
documents' `corpus.<source>.<table>` datasets (`store.py:65`) are the same idea with the check
missing. It prevents "the writer and the reader disagree about a column" and keeps shape following
the source (`datasets.md`). A store with one internal source (block-store) can leave `products.py`
empty; the file is small.

### 2.3 The customer contract

`datasets.py` holds the schemas customers can rely on, with `event_at` and `available_at` first
when the data is read as of a time (skill rule 5; market-store `datasets.py:31-32`). A read refuses
a `schema_version` it does not know (`SchemaUnknown`, the library's error). `open_store()` in
`__init__.py` is the only way in; customers get a `Store` with read methods and never a path.
Domain read methods (a ticker moment, a block range) are the repo's own and are not in the
template.

### 2.4 Versions, manifests and the catalog

- **Versions and manifests come from the library**: `write_version` (`.partial`, describe, verify,
  rename; refuses an existing version), `check_version`, `Manifest`, `Entry`
  (`packages/store/src/vibes_store/version.py:34,87`, `manifest.py:101`). Both the corpus
  (`store.py:150`) and block-store (`publish.py:140`) hand-wrote or are replacing this. The
  template never writes files itself.
- **The manifest lives where the version's shape says** (store-package.md 7.3): a `manifest.json`
  beside a multi-file version, the catalog row for a one-file version. The template defaults to the
  folder form because `write_version` makes it.
- **Catalog: the template ships the library's `SQLiteCatalog`** in the store's own SQLite file
  (`catalog.py` in the library, `catalog.py:63`), because one machine with a small registry is the
  common start (the corpus does exactly this, `store.py:109`). It sits behind the `Catalog`
  protocol, so the choice is a swap, not a rewrite. Two documented alternatives, not scaffolding:
  - **Postgres** (`PostgresCatalog`, `catalog_postgres.py:34`) when the registry is shared across
    people or machines (`moving.md` "Where the catalog lives"; market-store began here).
  - **A domain table behind the protocol** when readers query by domain columns (market-store's
    vendor, underlying, block: `catalog.py:78-95`; block-store's `layer_packages`). Choose it only
    when a measured query needs the columns; the library's table keeps the whole manifest anyway.
- **Not shipped:** names, pins. The library has them (`names.py`); add them when a reader needs
  `current` rather than "latest" (store-package.md 7.4). Plain digests or `(dataset, version)`
  pins cover replay until then.

### 2.5 The reader

`reader.py` is a `scan(files, columns, filters)` that the store calls with the files its catalog
resolved. Rules, all from market-store `docs/reader.md` and `scan.py:36-101`:

- Columns and filters are arguments and are pushed into the Parquet read. The default for a new
  read method is the columns it needs, not the whole table. Evidence: football-scans has 40+
  unfiltered `read_table(...).to_pylist()` calls; the corpus `_read` (`store.py:190`) still reads
  whole files (`glide-path-audit.md`, template item 1).
- One file through pyarrow, several through DuckDB `read_parquet([files], union_by_name=true)`,
  with the order stated (`scan.py:93-98`). The split is a measurement (0.9 ms against 4.5 ms for
  one block; 13.6 ms against 37.6 ms for 52), written in the docs. The template ships the split as
  the default and the doc says "re-measure if your files are different" (skill: a different tool
  needs a measurement).
- The reader is given files, never a folder pattern across versions. It never globs version
  folders; the catalog lists the live versions. Partition globs inside one verified version (the
  corpus's `week=*/`) are fine.
- Big results stream as record batches rather than lists of Python rows.

### 2.6 The CLI

Three commands, on cyclopts as `py-cli` does (`cli-feature` skill; exit codes 0, 1, 2; `--json`):

- `status`: holdings and use against the budgets in `docs/storage.md`, from the catalog and disk
  (market-store `commands/status.py`; block-store `pkg-doctor storage`).
- `verify`: every live version against its manifest and catalog sha, read only
  (`vibes_store.check_version`; market-store `commands/verify.py`).
- `publish`: a version from the working location to the official home. It is explicit and never a
  side effect of a read (`moving.md`). A store with no remote tier ships `publish` as "writes a
  version through `write_version`"; the remote step is the add-on.

Not shipped: `migrate`, `backfill`, `checkout`, `retire`. Market-store's `migrate_schema` and
`backfill.py` (137 lines) existed because a registry that predated the policy needed manifests; a
store born on the template never needs them. Block-store's `retire` carries a readers-audit gate
and chunked deletes of a 30 GiB SQLite file, which no other store has.

### 2.7 The boundary test

`tests/test_boundary.py`: scan the repo's Python for opens of the store's root, catalog file or
folder by path (a regex list the store sets), outside the store package and its tests; fail on a
hit unless the line carries `# <store>: direct (<reason>)`. Evidence: block-store's
`readers_audit.py` exists because 25 call sites opened `blocks.sqlite` before anyone looked; it is
a text heuristic that reports "a place to look" and has an accept marker for reviewed exceptions
(`readers_audit.py:1-20`). Market-store and the corpus say "nothing outside opens the files"
(ADR 0021) and check nothing. Policy: make it a failing test from day one, because a new store has
no old callers, so there is no migration to wait for. Keep the heuristic, the marker and the
reason; do not build a linter.

The shared piece is the scanner, not the patterns. Put the scanner in the library
(`vibes_store.testing.boundary(root, patterns, exempt)`) once two stores use it; until then the
template carries it (question 3).

### 2.8 Conformance tests

`tests/test_conformance.py` calls `vibes_store.testing.catalog(make_catalog)` and
`.versions(tmp_path)` (`testing.py:31,64`), as market-store does (`test_catalog.py:34`). Plus the
store's own: a write that violates a product is refused; an unknown `schema_version` is refused; a
published version is not rewritten; a reader returns only the requested columns. These are the
audit findings turned into tests.

### 2.9 Docs

`docs/overview.md` (what the store owns, its two contracts, its sub-stores), `datasets.md` (the
schema tables, the as-of columns, which source owns which product), `reader.md` (what a read
costs, with a measurement), `run.md` (the three commands). Plus the row or rows in the repo's
`docs/storage.md` dataset inventory: store, source, shape and key, format, official home, copies,
retention, reader, sharing class (stock-vibes `storage.md:27`). `pkg-doctor` and `test-doctor`
already check a package has these files and that tests mirror `src/`.

## 3. What the template must not include

- **A catalog choice made for you.** SQLite is the starting point, not a rule; Postgres or a
  domain table is a swap behind `Catalog`. Do not generate Neon code or credentials.
- **Names and pins.** One store (block-store) uses names; market-store went without. The library
  has them for the day a reader needs `current`.
- **A remote tier, R2 or HF code.** `remote_tier.py`, `r2.py` and block-store's `push.py` are each
  specific to their stores' sharing class and tooling. `data-pull` and `moving.md` cover it; add
  as a sub-store when a dataset's sharing class is `shared`.
- **A fetch log, rate limiter, raw archive, calendar, block keys.** Market-store's domain and
  sub-stores (ADR 0021).
- **`migrate`, `backfill`, `retire`, `checkout`.** One-off or one-store (section 2.6).
- **Views and derived datasets.** ADR 0021 allows them with pinned inputs; the first one is
  designed with its store. No generic view builder until two stores want one.
- **Hive partitions, row group sizes, file-size targets** beyond the skill's defaults (zstd,
  sorted by the read key, few large files). Partition columns are a per-dataset reading
  decision (corpus: week and ticker; market: block).
- **Thresholds and budgets.** No size limits, row counts or timeouts that no policy or evidence
  gives (owner: no invented gates). `status` reports against the numbers the repo writes in
  `docs/storage.md`.
- **A JSONL or CSV writer.** Parquet only; the append-ledger helper from `glide-path-audit.md`
  item 5 is a separate library question.
- **A SQLite connect helper.** Item 6 of the audit is real (both repos hand-wrote it dozens of
  times) but it is the library's, not the store package's.
- **ADR-style statements about the repo.** The template writes the package's docs only; the repo
  records its own decisions.

## 4. Open questions for the owner

1. **Does the template default the catalog to the library's `SQLiteCatalog`?** The evidence says
   yes for a one-machine start (corpus), but market-store began shared. Recommendation: SQLite
   default, one doc paragraph on when to swap.
2. **Where does the reader skeleton live: the template or the library?** `scan.py` is generic (it
   knows only files, columns, `where`, and an `event_at` range), about 100 lines, and both
   market-store and the corpus need it. Recommendation: template copy now; promote to
   `vibes_store.reader` when the corpus adopts it (second user), which the skill already says about
   shared helpers.
3. **The boundary scanner: template-local or `vibes_store.testing`?** Same question, same
   recommendation: the library once a second store runs it.
4. **Should every store be a package named `<domain>-store`?** The corpus store is a folder inside
   `feeds` (ADR 0020 puts it there). Recommendation: the name matters less than the contracts; a
   store inside a domain package that has the same files and tests is a store. The template is for
   new packages; existing stores adopt the parts, not the folder.

## 5. How an existing store adopts it

Adoption means reading the template as a checklist, not regenerating the package. Nothing is
redone.

- **market-store: already there.** It has `datasets.py`, `products.py`, `catalog.py`, `scan.py`,
  `cli.py`, conformance, docs, inventory rows. Gap against the template: the boundary test
  (2.7). One test file; no code moves. Its Neon catalog, names-free pins, remote tier, fetch log
  and backfill stay as domain parts.
- **corpus (feeds): next.** Has library versions and `SQLiteCatalog`. Gaps, in order: (1) a reader
  with `columns=` and filters (`store.py:190-203` reads whole files), (2) products declared by its
  sources (the adapters pass tables now), (3) conformance tests and the boundary test,
  (4) `status`, `verify`, `publish` commands (today `python -m stock_vibes_feeds`), (5) the
  `docs/storage.md` row updated as the corpus moves. Each is additive; the on-disk layout
  (`<source>/<table>/<batch>.<n>/`) does not change, so no data migrates.
- **block-store: per its adoption plan** ([block-store-adoption.md](block-store-adoption.md)).
  Phases 1-7 move it onto the library's manifest, catalog (SQLite in the same file, which the
  template allows) and names; the template adds nothing to that order. The template's boundary
  test is the existing `readers-audit` made a failing test (`--strict`) at the end of that work;
  conformance is phase 6; the CLI on cyclopts is phase 7. Not a rewrite: it keeps its
  domain commands, retire and layer packages.

The template carries no code a store must keep in sync. When a part moves to the library (reader,
boundary scanner), the stores that copied it delete their copy in one change and import the
library's.
