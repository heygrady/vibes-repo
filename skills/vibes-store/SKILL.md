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

**Starting something new?** What each kind of data gets by default on the Mac, on Drive and on a job host is
one table: disk-upkeep's [contract](../disk-upkeep/references/contract.md). Labels and review notes are a
label rig, never a store of your own (`example-models`' `label-rig`).

## Stores and sources

A **store** is the repository pattern for data (`<domain>-store`: `example-ml`'s block-store,
`example-workbench`'s market-store; `example-workbench` ADR 0021). It owns two contracts:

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

## Never a file per item

**A step that writes one file per response, reply, page, crop, key or document is a design error**,
even in a trial and even in scratch. It looks harmless at 50 items and cannot be copied, listed,
shared or backed up at scale. `example-workbench`'s raw archive was 1.56 million files for 5 GB: at Drive's
three new files a second, a six-day upload. As Parquet it is 163 files and 2.7 GB, and it can be
queried (2026-12-25). Before a producer's first full run, **count the files it will write; past
about 1,000, change the form first**:

| What | Form |
| --- | --- |
| Rows, scores, labels, extracted text, per-page or per-document output | one Parquet file per step or coarse part, a row per item |
| Raw responses as received (API JSON, vendor files) | a local SQLite inbox, packed into Parquet, a row per response ([file-layout.md](references/file-layout.md#raw-responses-an-inbox-then-parquet)) |
| Model replies and logs of a round | loose only while the round runs; then one Parquet (`rig_core.compact.compact_round`) |
| Pictures: scans, crops, thumbnails | WebDataset `.tar` shards of 100 to 500 MB with a Parquet index (`vibes_store.image_shards`: `write_image_shards`, `ImageShardReader`); small thumbnails may be a Parquet binary column |
| A cache that grows by key | SQLite, or `ImageShardCache` for pictures: a segment per run, kept under its `asset.json` budget (`record_budget`) with `trim`; `compact` only when small |
| An old tree nobody will rewrite | packed as it is: `python -m vibes_store.cache file --pack` |

`repo-doctor storage` warns (`storage-small-files`) for a folder of over 500 files under 1 MiB, in
`.local/` and in the archive. For **remote durable stores (Drive / GCS / S3 / Dropbox)**, pack
outputs with `"drive": {"pack": true}` (canonical format: `.tar.zst` shard(s) + `_pack.json` index
uploaded last, verified by checksum; refuse loose-beside-pack). Thresholds on both reads and writes:
`>500` loose files = WARN, `>5,000` = REFUSE unless packed. (Unifying `vibes_scheduler.drive_pack`
and `vibes_store.cache` behind `vibes-store pack|push|verify|fetch` is tracked in
`.devnotes/tickets/open/261228-pack-by-default-durable-storage.md`.)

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

- **A different tool needs a measurement**, written beside the code that uses it (`example-ml`'s
  point reads: 2 ms on pyarrow against 28 to 32 ms on DuckDB). Habit is not a reason.
- **JSONL** stays only for append-only ledgers a human reads, turned into Parquet for readers.
  **CSV, pickle and joblib** are not dataset formats.
- **A `.duckdb` file** is scratch or a hand-off to a worker (opened read-only), never a record and
  never published; Parquet is the default hand-off. DuckDB as a working store is out: one writing
  process, where SQLite lets others read during a write.
- **DuckLake** (and Iceberg, Delta, lakeFS): not yet. Revisit when we hand-write snapshots, time
  travel or compaction, published data needs row edits, or one publish must commit several
  tables together ([datasets.md](references/datasets.md#not-yet-ducklake-iceberg-lance)).

## Where each store fits

Every filesystem or cloud volume organizes by `projects/<repo>/` and carries the **same**
`asset.json`, lease, and budget contract (`disk-upkeep`): disk resources are managed with the same
discipline as compute, never left unmonitored.

| Store / Volume | Path contract | Holds | Reached with |
| --- | --- | --- | --- |
| **local volume** | `~/projects/<repo>/.local/<asset>` | hot working state: caches, short-leased scratch, SQLite working stores | local path |
| **archive volume** | `~/projects/<repo>/.archive/<asset>` | after the switch to Drive, a cache of the repo's Drive folder (`vibes_store.cache`); before it, the USB archive. Never worked on in place | local path, after checkout (`archive-upkeep`) |
| **tailscale-volume** | `tailscale-volume/projects/<repo>/<asset>` | network-shared archive (Tailscale SMB/SFTP), visible to local and `tailscale-gpu` | mounted path or SFTP |
| **tailscale-gpu-volume** | `tailscale-gpu-volume/projects/<repo>/<asset>` | `tailscale-gpu` host's local NVMe scratch, caches, and active run folders | SSH / job driver |
| **google-drive** | `google-drive/projects/<repo>/<asset>` | the record, for every runner (Colab, `tailscale-gpu`, RunPod, Vast.ai); same archive/lease contract | native mount (Colab) or `rclone` |
| **R2** | bucket by digest | shared Parquet by digest; meeting point for workers without disk | DuckDB `r2://` with a session secret |
| **Hugging Face** | private repo + rev | models and label datasets, versions as revisions | leased checkout or `hf://` |
| **Neon** | app database | app tables and shared registries | app code writes; DuckDB read-only |

Google Drive is the home for large products and job outputs. Which login each machine uses, what it
can see, and how a job writes there: [google-drive](../google-drive/SKILL.md).
Where each product lives is declared once per repo in `storage/homes.json` (record, mirrors, a
reading per machine) and resolved by `vibes_store.homes.home(name)`, which raises rather than guess
(`packages/store/docs/homes.md`); code never hard-codes a product's folder.

How to reach each, in Python and TypeScript, as run against the pinned DuckDB:
[reach.md](references/reach.md).

## Rules that catch the usual mistakes

- **Reference, never duplicate:** read through the owner's reader with filter/column pushdown;
  downstream products store keys/ids + manifest, never copies of GBs of unused upstream rows; eval
  and training staging hard-links or reads in place, never `cp -r` of datasets or weights.
- **No thrashing or splashy publishes:** write to a temp file, verify, rename; reuse unchanged
  partitions by content digest; bound rollbacks (`keep 1` per partition/year) and host replicas
  (`current + previous`); keep mutable staging under Time Machine–excluded roots.
- **Upgrade by default & release cascade:** consumers read `current` unless explicitly pinned for a
  frozen eval with a ticket; publishing a new version includes upgrading live consumers and
  retiring superseded local/host scratch in the same pass.
- Publishing is explicit, never a side effect of a read; a copy is verified before its source
  goes ([moving.md](references/moving.md)).
- Secrets come from the environment into a session `CREATE SECRET`; never
  `CREATE PERSISTENT SECRET`, never a key in SQL text that is logged, a manifest or a URL
  ([reach.md](references/reach.md#secrets)).
- Every store and volume has a budget in the repo's `docs/storage.md`; going over one is a review,
  like spend.

## Adopting it

A repo adopts it where it touches data: new datasets follow it from the start; an old one moves
when it is next changed, by a ticket, not a sweep. The order per repo is in the proposal
(section 4): `example-ml` aligns its manifest; `example-workbench` records an ADR replacing ADR 0003's
"DuckDB when a query outgrows" and adds a DuckDB reader and `storage:status`; `example-models`' label
builders write through DuckDB; `example-legacy` by touch. A shared `open_store()` helper waits until two
repos hand-write the same connect code; it would live in vibes-package.
