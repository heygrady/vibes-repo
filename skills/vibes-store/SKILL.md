---
name: vibes-store
description: How a vibes-style repo manages its data - every dataset declared, typed, versioned and owned, and a tool per job (Parquet for datasets at rest, DuckDB to query and transform them, Arrow in memory and pyarrow for measured hot paths, SQLite for working stores, Neon Postgres for app data and shared registries), where each store fits (local, archive, R2, Hugging Face, workers), the manifest, versions and names, as-of timestamps, append-only writes, the file layout (file sizes, partitioning, no small files, compaction, content digests, portability), publishing and sharing classes, secrets for DuckDB and budgets, with recipes verified against the pinned DuckDB. Use when adding or changing a dataset, choosing a format or a store, writing code that reads or writes Parquet, SQLite, Postgres, R2 or Hugging Face data, handing data to a worker, publishing data, adding DuckDB to a repo, deciding how to partition or size files, when a store holds thousands of small files, or when data is kept as JSONL, CSV, pickle or an ad-hoc SQLite file and should not be.
---

# vibes-store

The owner (2026-12-04): "The goal is to make it our policy to manage our data properly." Not
one engine for everything: **every dataset is managed the same way, and each tool has one job.**
The lifecycle of folders on disk (leases, designations, the archive) stays in `local-upkeep`,
`archive-upkeep` and `disk-upkeep`; this skill is what the data is, how it is read and written,
and how it moves. The decisions behind it, with the owner's answers:
vibes-repo `.devnotes/projects/07-store-policy/proposal.md`.

**Practical first.** Every rule here follows common good practice and has to make sense at real
scale. A rule that makes noise, does not scale, or asks a consumer to do something pointless is a
bad rule: say so and change it, do not comply around it (owner, 2026-12-04).

## Stores and sources

A **store** is the repository pattern for data (`<domain>-store`: football-scans' block-store,
stock-vibes' market-store; stock-vibes ADR 0021). It owns two contracts:

- **With its customers**: the datasets it serves, their schemas, the as-of rule and the read API.
  Nothing outside the store opens its files or catalog by path.
- **With its sources**: what each hands over and how it is checked on the way in.

A **source** owns what it acquires: the acquisition tooling (a vendor or source package when it
needs one) and the declaration of its product, the dataset as we keep it (schema, version, key,
sharing class). A product may carry more than the customer contract; the store keeps it and maps
it to that contract. Its shape is the source's own ([datasets.md](references/datasets.md)).

- **A store may serve a view of another store's data**: a derived dataset with pinned inputs,
  rebuilt when they change, never a copy reshaped in place.
- **The machinery is shared, not re-made**: versions, manifests, the catalog, names, pins, copies
  and errors come from the **`vibes-store` library** (vibes-repo `packages/store`); a part with its
  own lifecycle (a fetch log, a raw archive, a cache) is a sub-store, and may lean on another
  library.
- **How many stores**: one per data domain a repo's customers see as one (market data;
  documents). A source is not a store.
- A repo without one makes it from the template (`pkg-doctor new py-store`),
  and the library's **conformance suite** runs in the store's tests.

## What every dataset gets

A dataset is any table a second step, a second person or a later run reads. Each one has:

1. **One owner**: the package that writes it (`code-organization`); everyone else reads through
   that package's reader, never a literal path.
2. **A declared schema**: an Arrow schema in the owner's code, a table in its `docs/`, a
   `schema_version` in the manifest. Readers refuse a version they do not know.
3. **A home and a retention**: which store holds the record and which hold copies
   (`asset.json`, `disk-upkeep`).
4. **Versions that never change**: a fix is a new version; identity is the file's sha256; a
   `manifest.json` says what a version is made of ([datasets.md](references/datasets.md)).
5. **A file layout on policy**: files of 100 MB to 1 GB, a small dataset in one file, tens of
   files not thousands, partitions only by coarse time or a key range that size demands, empty
   units in the catalog not on disk ([file-layout.md](references/file-layout.md)).
6. **Time it can be read as of**, where a replay, backtest or model reads it at a point in time:
   `event_at` and `available_at`, both required ([datasets.md](references/datasets.md#timestamps)).
7. **A sharing class** that decides where its bytes may go: `shared`, `personal`, `excluded`
   ([moving.md](references/moving.md)).
8. **Pinned tools**: the exact DuckDB version, through the repo's dependency age gate.

## A tool per job

| Tool | Its job | Not for |
| --- | --- | --- |
| **Parquet** (zstd, typed) | every dataset at rest and every published version, on any store | data still being written row by row |
| **DuckDB** (in process) | the default for querying and transforming datasets: scans, joins, aggregates, Parquet writes, remote reads (R2, `hf://`), reading SQLite and Postgres for exports | point reads on big files; a working store; app writes |
| **Arrow** (pyarrow, `@duckdb/node-api`) | data in memory between steps, and hot paths where a measurement shows pyarrow is faster (a cached footer and row-group statistics for point reads) | files on disk (write Parquet) |
| **SQLite** (WAL) | working stores: registries, ledgers of ids, fetch logs and rate limits, a build in progress; several agents read while one writes | a dataset other steps scan; anything published |
| **Postgres** (Neon) | app data the dashboards serve and shared registries, written only by the app's own code and migrations | bulk history (that is Parquet on R2) |

- **A different tool needs a measurement**, written beside the code that uses it (football-scans'
  point reads: 2 ms on pyarrow against 28 to 32 ms on DuckDB). Habit is not a reason.
- **JSONL** stays only for append-only ledgers a human reads and raw responses as received; both
  are turned into Parquet for readers. **CSV, pickle and joblib** are not dataset formats.
- **A `.duckdb` file** is scratch or a hand-off to a worker (opened read-only), never a record and
  never published; Parquet is the default hand-off. DuckDB as a working store is out: one writing
  process, where SQLite lets others read during a write.
- **DuckLake** (and Iceberg, Delta, lakeFS): not yet. Revisit when we hand-write snapshots, time
  travel or compaction, published data needs row edits, or one publish must commit several
  tables together ([datasets.md](references/datasets.md#not-yet-ducklake-iceberg-lance)).

## Where each store fits

| Store | Holds | Reached with |
| --- | --- | --- |
| **local** (`.local/`) | caches, scratch, leased checkouts; the SQLite working stores | a path |
| **archive** (USB, NAS) | the record: official copies, raw responses as received, cold data; never worked on in place | a path, after a checkout (`archive-upkeep`) |
| **R2** | shared Parquet by digest; the meeting point for workers without disk | DuckDB `r2://` with a session secret |
| **Hugging Face** | models and label datasets, private, versions as revisions | a leased checkout for training and long jobs; `hf://` for ad-hoc reads and workers without disk |
| **Neon** | app tables, shared registries | app code writes; DuckDB `ATTACH ... (TYPE postgres, READ_ONLY)` reads |
| **workers** (sync host, RunPod, Actions, Cloudflare) | compute, never a record | checkouts or remote reads ([moving.md](references/moving.md#workers)) |

How to reach each, in Python and TypeScript, as run against the pinned DuckDB:
[reach.md](references/reach.md).

## Rules that catch the usual mistakes

- A read goes through the owner's reader and pushes its filters and columns down; never "load it
  all, then filter", never a copy of a subset (store its ids).
- A write goes to a temp file, is verified, then renamed; published files are never modified.
- Publishing is explicit, never a side effect of a read; a copy is verified before its source
  goes ([moving.md](references/moving.md)).
- Secrets come from the environment into a session `CREATE SECRET`; never
  `CREATE PERSISTENT SECRET`, never a key in SQL text that is logged, a manifest or a URL
  ([reach.md](references/reach.md#secrets)).
- Every store has a budget in the repo's `docs/storage.md`; going over one is a review, like spend.

## Adopting it

A repo adopts it where it touches data: new datasets follow it from the start; an old one moves
when it is next changed, by a ticket, not a sweep. The order per repo is in the proposal
(section 4): football-scans aligns its manifest; stock-vibes records an ADR replacing ADR 0003's
"DuckDB when a query outgrows" and adds a DuckDB reader and `storage:status`; vibes-model's label
builders write through DuckDB; tecmo by touch. A shared `open_store()` helper waits until two
repos hand-write the same connect code; it would live in vibes-package.
