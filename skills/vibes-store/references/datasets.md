# Datasets: schema, versions, manifest, time

The generic half of what was `example-models`' `layer-store` (words, versions and names, lifecycle,
files, anti-patterns), with `example-workbench`'s contract rules and label-dataset's manifest, as one
shape. Corpus specifics (layer packages, the page base, the adoption phases) stay in
`layer-store`, which points here.

## Tiers

| Tier | Holds | Format | Home |
| --- | --- | --- | --- |
| **raw** | inputs as the producer wrote them | as received, compressed, never changed | archive (the record) |
| **working** | registries, ledgers of ids, work in flight | one SQLite file, WAL | local, small |
| **published** | finished versions, views, model outputs | Parquet with a manifest, immutable | archive (record), checkouts elsewhere |
| **released** | what a customer or HF gets | the published files plus a release manifest | archive, HF |

The record is the raw tier, the code, the registries and the published files. The working store
is not the record: every derived row in it can be rebuilt, so it is never backed up by copying the
whole file as routine ([moving.md](moving.md#backups-and-transfers)).

## Words

Use the mainstream word in new docs; a repo's own word stays where it is established and is
defined once in that repo.

| Word | Means | Mainstream |
| --- | --- | --- |
| **dataset** | a table or family of tables with one owner and one schema | table, dataset |
| **version** (a corpus repo's **build**) | one materialization, with its own id; never changed after publish | dataset version, snapshot |
| **name** | what a reader asks for (`current`, `next`); points at one version | tag, alias, ref |
| **promotion** | a candidate built beside current, checked, then the name moves | write-audit-publish |
| **pin** | a reader resolves a name once and records the version | version pinning, a lockfile |
| **view** | a version that admits some rows of a base version, stored as ids plus the base's pin | a view, **not a copy** |
| **partition** | one physical file of a version ([file-layout.md](file-layout.md)) | Hive-style partition |
| **subset** | a named selection (a holdout, an id list), stored as ids | a filter |
| **split** | train, validation, holdout | split |
| **sample** | a seeded draw | sample |
| **snapshot** | a verified whole-file copy of a working store, for a compaction | backup checkpoint; not a release |
| **asset** | anything with an `asset.json` record (`disk-upkeep`) | asset |

"Slice" is not a word here: say partition, subset, split or sample.


## Shape follows the source

A dataset keeps the shape its source has, and each consumer's shape is a derived dataset, built
by a transform with pinned inputs. Do not force a source into a consumer's key.

- **Sources stay natural.** A news archive is keyed by document, a filing by accession number, a
  market feed by symbol and time. Store each that way, raw as received, then normalized in the
  same key.
- **Consumer views are derived.** A ticker-by-week view of the news for a backtest is a version
  whose inputs are the document dataset and the linker that maps documents to tickers. When the
  linker improves, the view rebuilds; the documents do not change.
- **Links are their own dataset** when the mapping is many-to-many or still being worked out
  (mentions, coreference, entity resolution), versioned by the code that made them.
- **A store may hold datasets of different shapes.** Its registry's domain columns serve the
  datasets that have them; the rest register by plain (dataset, version).
- When unsure how a new source should be keyed, start with how it identifies its own records.

## Schema

- One Arrow schema per dataset, in the owning package's code; the same table in its `docs/`.
- **Meaning changes get a new dataset name. Added columns are a minor version.** A change to the
  grain or the identity is a major version, with an ADR in repos that keep them.
- Readers check `schema_version` and refuse one they do not know.

## Versions and names

- **A version is minted once and never rewritten.** Its identity is the sha256 of each file; a
  path may also carry a human version (`v14`, `r3`, `year=2024`). Where a store tracks small
  logical units inside files, a unit's identity is a digest of its rows, not of a file
  ([file-layout.md](file-layout.md#digests-what-each-one-identifies)).
- **Names move, versions do not.** A name (`current`, `next`) points at one version, and every
  move is a history row with its reason.
- **Names and version ids are separate namespaces.** A new name never equals a version id; where
  an old one does, the name wins and the version is reached only by an explicit pin.
- **Readers resolve a name once and pin the version**; a run records what it read (`example-workbench`'s
  `MarketPin`, a block id to its digest). A version id in a query is a pin; a name in a query is
  a bug.
- **Reuse and staleness keys read declared versions and data digests, never a hash of our own
  source.** A hash of imported source files is a false-alarm machine: any unrelated edit reruns
  unchanged work. Record code identity (commit, dirty flag) as provenance only.
- **The author of a change that alters output bumps the producer's declared version** (package
  semver or step `code_version`), visible in the diff and changelog. Downstream staleness follows
  from upstream versions, the way Yarn and uv resolve pins across a dependency graph.
- **Every derived row carries its input hash and code version**, so staleness is found by
  comparing hashes, never by date.
- **Publish what is frozen in practice; guard the rest.** Data still being written stays in the
  working store. Data that could grow in theory but has no planned writer is published, and every
  write path refuses a published version, so later growth goes to a new version, never silently
  into it.
- **Retention:** the current and next version of each name, and every version a live release or
  a current model pins. Everything else is history: retired from the working store, kept on the
  archive only if a rebuild would not reproduce it (`disk-upkeep`).

## The manifest

One manifest per **version**, the unit a store publishes and a reader pins: a record, not
necessarily a file. Where it lives follows the version's shape, as lakehouse formats keep
metadata in a catalog rather than a sidecar per data file:

- **A version of several files** (a layer package, a label dataset with splits): a
  `manifest.json` beside them, its sha recorded in the store's catalog.
- **Logical units inside files** (`example-workbench`'s weekly blocks, rows in a file per year): the
  catalog row is each unit's manifest, with its content digest and the file that holds it. No
  sidecar per unit, and never a file per unit ([file-layout.md](file-layout.md)).

Both give the same `Manifest` (the library's `Catalog.manifest`). The shape, as a file:

```json
{
  "dataset": "daily-bars",
  "version": "r3",
  "schema_version": "1.2",
  "code": { "package": "market-store", "commit": "<sha>" },
  "inputs": [{ "dataset": "...", "version": "...", "sha256": "..." }],
  "files": [{ "path": "part-0.parquet", "sha256": "...", "bytes": 0, "rows": 0 }],
  "sort": ["underlying", "day"],
  "created_at": "2026-12-04T00:00:00Z"
}
```

A run's pin is a separate, smaller record (what was read, not what was made). Where a repo's
contract already lists every block with its digest in a registry (`example-workbench`), that registry is
its manifest until drift says otherwise.

## Timestamps

- Every instant is Arrow `timestamp(us, "UTC")`; column names end in `_at`.
- **As-of datasets** (read by a replay, a backtest or a model at a point in time) carry
  `event_at` and `available_at`, the earliest moment we could have known the row; both required,
  a row without them is refused. A source's edits served later never leak back.
- Other datasets (labels, build outputs) keep the instants they have (`labelled_at`,
  `built_at`) and say so in their schema table.
- `fetched_at` or `ingested_at` is per version, not per row.

## Lifecycle (write, audit, publish)

1. **Plan**: the version id, its pinned inputs, what it promises.
2. **Write** to the working store or straight to Parquet, temp then rename.
3. **Audit**: counts and checks against the promise; a failed audit drops the version.
4. **Publish**: manifest written, every sha verified, registry updated. From here it is immutable,
   and every write path refuses it (`example-ml`'s `assert_writable`).
5. **Promote** a name, with a history row.
6. **Serve** through the owner's reader.
7. **Retire** once no reader reads it there: the gate is a readers audit (every direct read
   migrated), then chunked deletes from the working store (SQLite: per-key `DELETE`s and
   `PRAGMA incremental_vacuum` in steps, no freeze). Leaving the store is not leaving use: the
   published files keep serving.

## Files

How big each file is, how many, what splits them, compaction, digests and portability:
[file-layout.md](file-layout.md). In short: zstd (level 3); sorted by the read key; files of
100 MB to 1 GB (a small dataset is one file); row groups of 100,000 to 1,000,000 rows unless a
measured point read needs smaller; partitions only by low-cardinality columns readers filter on,
each holding at least 100 MB; never a file per key or per small logical unit.

- Plain Parquet, so pyarrow, polars, DuckDB, hyparquet and DuckLake (`ducklake_add_data_files`)
  can all read or adopt the files without a rewrite.
- Verify the data files by the sha list in the manifest; the manifest itself is checked by its own
  sha where a catalog records one.

## Working store budget

The working store holds registries and work in flight, so it stays small and its budget is a
number the repo writes down. Growth is a version landing in the working store and never leaving:
the doctor flags published data still holding rows there.

## Not yet: DuckLake, Iceberg, Lance

**DuckLake** (owner's question, 2026-11-11: "too much too soon for too little gain?") adds catalog
snapshots, time travel, multi-table commits, inlined row edits and compaction. Our versions are
written whole and never edited, and the version id is the snapshot. It would route every write
through DuckDB, take ownership of the files (its names; its cleanup deletes them), hide the current
files from readers without the catalog, and keep a SQLite catalog to one machine. Plain Parquet
keeps adoption later to `ducklake_add_data_files`, not a rewrite. **Revisit when** we write
snapshot, time-travel, compaction or cleanup code by hand; published data needs row edits; or one
publish must commit several tables atomically. Trial on copies, never the archive's.

Also not: Iceberg and Delta (many writers on object storage), lakeFS (a server), Lance (new;
perhaps for vectors), one SQLite file per version (no compression, a second frozen format, ATTACH
defaults to 10 databases).

## Anti-patterns

- A view or subset made by copying its base's rows.
- A file per key or per small logical unit: thousands of tiny files ([file-layout.md](file-layout.md)).
- Rewriting a published version; reusing a version id; a name in a query.
- A second format for the same kind of frozen data; a folder copied without a manifest.
- A per-consumer copy of a subset instead of its ids.
- Copying the whole working store as the backup routine, or to sync a worker.
- `VACUUM` in place on a big SQLite file; one read transaction for a whole run (it pins the WAL).
- Point reads by a random key through a secondary index on a big table: every row is a random
  seek (`example-ml`: 150 to 260 ms a page cold, against 12 s for a whole build read by key
  range). Scan by range, or read the Parquet.
