# File layout: how a dataset sits on disk

How a dataset's rows become files: how big each file is, how many there are, what splits them,
how a growing dataset is written and compacted, what a digest identifies, and what keeps the
layout portable. The rest of the dataset shape (schema, versions, the manifest, time) is in
[datasets.md](datasets.md); copies and publishing are in [moving.md](moving.md).

The owner (2026-12-05): "optimize for portability; split by what is sane from a performance
perspective", and "thousands of tiny files IS NOT PORTABLE". The numbers below are the industry's
(sources at the end), reconciled with the owner's own instinct: "Probably 5-10 files usually,
1gb to 5gb in total size or 10mb to 100mb per digest."

## Two units: the logical unit and the file

A store may track data in small **logical units** (`example-workbench`'s weekly block: one dataset, vendor,
ticker and week) for fetching, coverage, refreshes and pins. That unit is a row range, a
registry row and a digest of its rows, **not a file**. Files are a physical choice, sized by the
numbers below. Keep the two apart: a logical unit small enough to refetch cheaply is far too small
to be a file.

## The numbers

| What | Policy | Why (sources below) |
| --- | --- | --- |
| **File size, target** | 100 MB to 1 GB of Parquet | DuckDB: 100 MB to 10 GB ideal; Delta: 256 MB to 1 GB; Iceberg: 512 MB |
| **File size, ceiling** | split past about 1 GB when the file is rewritten (an open period); about 10 GB for a frozen file | DuckDB's upper bound; a rewrite of the open file must stay cheap |
| **Small file** | under 10 MB, unless it is the whole dataset or the whole partition | the owner's floor; Iceberg compaction treats under 75% of target as small; Athena: "the overhead of the columnar file format outweighs the benefits" |
| **Files per dataset version** | usually 1 to 20; tens is fine, hundreds needs a reason | the owner: "5-10 files usually"; Athena lists in pages of 1,000 |
| **Files per folder** | warn at 1,000; never 10,000 | Athena: "more than 1000 files in a partition" causes serious issues; FAT32 caps a folder at about 65,534 entries; the owner's "> 10,000 files in a folder" |
| **Files per repo store** | thousands at most; never near 300,000 | OneDrive and Dropbox both slow past 300,000 synced items |
| **Row group** | 100,000 to 1,000,000 rows (or about 128 MB) | DuckDB: "row groups of 100K-1M rows"; Athena's default 128 MB; Parquet: 512 MB to 1 GB for scans |
| **Partition only when** | each partition holds at least 100 MB (1 GB is better) | DuckDB: 100 MB per partition; Databricks: 1 GB, and none under 1 TB of data; BigQuery: clustering below 10 GB |

A small dataset is **one file**, whatever its size: a 3 MB dataset in one 3 MB file is on policy;
the same 3 MB in 1,000 files is the small-files problem. **The cost of small files is their
number**, so the floor and the partition minimum bind only past about 20 files: a dataset in 20
files or fewer is on policy whatever their sizes. A store may keep one coarse time grain (a file
per year) across all its datasets for simple rolling writes, even where a small dataset's years
are a few KB each. Exception: point reads measured to need
small row groups (a page read by key) may use them, with the measurement beside the code
(`example-models`' `layer-store`: 2,048-row groups, 2 ms a page).

## What splits a dataset

Partition by what readers filter on **and** what keeps files in the size band, in this order:

1. **The dataset** (and its source, where several feed one dataset): always its own folder.
2. **Time, coarse**: a year, or a quarter or month only when a year would pass the ceiling. Time
   is the usual axis because data arrives in time and old periods freeze.
3. **A key range, only if size demands it**: tickers A to F, G to M. Never a folder per key value
   (a ticker, a document, a page): a high-cardinality partition column is the classic
   over-partitioning mistake (Athena, Databricks, Palantir).

Inside a file, **sort by the read key** (`underlying, event_at`; `source, scan, ord`) so row-group
statistics (min and max per column) let a reader skip what it does not need. With a sort, a file
of every ticker for a year reads one ticker as fast as a file per ticker did, without the files.

- **Hive-style folders** (`year=2024/`) only for columns readers filter on, few values each.
- **Name files for their range**, not a counter: `year=2024/part-0.parquet` or
  `2024.parquet`; a second part when the period splits.

## Growing datasets: the open partition and compaction

Data that keeps arriving (a weekly fill, a daily pull) writes to **one open partition** (the
current year or quarter) and leaves the closed ones frozen.

- **Rewrite and rename**: a fill reads the open file, merges its new rows, writes a new file to a
  temp name, verifies it, then renames it into place and updates the catalog in one transaction.
  The old file stays until no pin needs it, then goes by the retention rule. At the band's sizes
  a rewrite is seconds.
- **Or append parts**: write each fill as its own small part beside the open file and compact the
  parts into it when there are more than a handful (Iceberg's rule: compact files under 75% of
  target; Delta's auto-compaction does the same). Pick one per store; rewrite-and-rename is
  simpler while the open file stays under the ceiling.
- **One writer per dataset at a time** (a lock file or the catalog's transaction): two writers
  rewriting one open file lose rows. Fetches may run in parallel; the write to the file is
  serialized and batched.
- **A period closes** when its last unit is final; its file is frozen from then on, and a
  correction is a new version of that file, never an edit.
- **Compaction is a write like any other**: new file, verified, catalog updated, old file retired;
  the logical units' digests do not change (below).

## Raw responses: an inbox, then Parquet

One compressed file per fetch looks harmless and is how a store dies: `example-workbench`'s raw archive reached
1.56 million files for 5 GB, most under 1 KB. Listing it took 20 minutes, no share or cloud drive could take
it, and copying it off a spinning disk ran at about 200 files a second (2026-12-25). Instead:

- **A row per response**, in one Parquet file per source, dataset and year: the keys it is looked up by,
  the fetch time, its sha256, and the **body uncompressed in a binary column**. Parquet's zstd then
  compresses across responses, which a 1 KB file compressed alone cannot, and DuckDB can read the body.
- **Fetches write to a local SQLite inbox** (WAL), never to the archive. A fetch does not wait for a
  share, and one that is not mounted loses nothing. The inbox holds the only copy, so it is data, not cache.
- **A pack step** moves the inbox into a new part: temp name, read back, every body hashed, renamed, and only
  then are the inbox rows deleted. Past a handful of parts a year is merged into one, the same way.
- **The name stays logical** (`raw/<source>/<dataset>/<key>/<version>-<time>.json`): logs keep it, and a
  reader finds the row in the inbox or in the year's parts by row-group statistics.
- **Not tar shards.** WebDataset is for pictures and audio streamed to training; small records looked up by
  key belong in Parquet.

The worked example: `example-workbench` `packages/market-store/docs/raw.md` and its ADR 0036.

## Empty units

A unit with no rows (the vendor had nothing that week) is a **catalog row with zero rows and no
file**. Negative caching lives in the catalog; an empty Parquet file is only footer, and a third of
a store's files can be nothing else.

## Digests: what each one identifies

A file's sha256 is not a stable identity for its data: "parquet bytes move with the writer, not
the data" (datom); the same rows written by another library version, compression level or
row-group size give different bytes (Kamu ODF, Hugging Face). So keep two digests:

| Digest | Of | Used for |
| --- | --- | --- |
| **File digest** | the file's bytes (sha256) | transfer and storage integrity, the object key, the manifest's `files` list |
| **Content digest** | a logical unit's rows, in a canonical form | identity: pins, refresh change detection, A/B baselines |

- **Canonical form for the content digest**: the unit's rows sorted by the read key, the declared
  schema's columns in declared order, written as Arrow IPC (uncompressed, no metadata) and hashed;
  or a hash of a fixed column-by-column encoding. Write the recipe down with its version; a recipe
  change is a migration of every recorded digest, done once.
- **Pins name content digests**, so compacting or rewriting a file never breaks a pin. A reader
  finds the unit's rows through the catalog (unit to file and row range or a key filter) and may
  check them against the content digest.
- **A whole-version identity** (a release, a model's training data) is the manifest's sha, which
  lists every file digest.

## Portability

The layout has to copy, sync and archive cleanly on macOS, Linux, Windows, FAT or exFAT drives,
cloud sync tools, `tar`, `rsync` and object stores.

- **Few files** (above): every copy tool pays per file (a stat, a request, a checksum); thousands
  of 4 KB files cost more in overhead than their bytes.
- **Paths under 200 characters** from the store root; Windows caps paths at 260 unless long paths
  are enabled.
- **Names never differ only by case** (macOS and Windows are case-insensitive by default); ASCII
  letters, digits, `-`, `_`, `.` and `=`; no `:` (`2024-W24`, not a timestamp with colons).
- **Object stores**: one object per file. R2 charges $4.50 per million writes and $0.36 per million
  reads; per-file objects make that noise, per-unit objects make it the bill and the listing time.

## Checks

Mechanical checks a doctor can run (proposed for repo-doctor's `storage` check and the store
library's conformance suite; vibes-repo ticket `261205-standards-file-layout-checks`):

- a folder under a declared dataset root with more than 1,000 files (warn) or 10,000 (fail);
- a dataset version with more than 100 files, or a median file under 10 MB when it holds more
  than 20 files;
- a Hive-style folder level with more than 1,000 distinct values (a key used as a partition);
- an empty Parquet file (zero rows) in a store that records units in a catalog;
- a path over 200 characters, or two paths that differ only by case;
- a catalog whose pins name file digests where the store declares content digests.

## Sources

- Apache Parquet, configurations: "We recommend large row groups (512MB - 1GB)."
  <https://parquet.apache.org/docs/file-format/configurations/>
- DuckDB, file formats: "The ideal range is between 100 MB and 10 GB per individual Parquet
  file"; "row groups of 100K-1M rows each". <https://duckdb.org/docs/2.0/guides/performance/file_formats.html>
- DuckDB, partitioned writes: "at least `100 MB` of data per partition".
  <https://duckdb.org/docs/2.0/data/partitioning/partitioned_writes.html>
- Databricks, file size: 256 MB under 2.56 TB, 1 GB over 10 TB.
  <https://docs.databricks.com/aws/en/delta/tune-file-size>; partitions: "With less than 1 TB of
  data, don't partition"; "at least 1 GB of data" per partition.
  <https://docs.databricks.com/aws/en/tables/partitions>
- Iceberg: `write.target-file-size-bytes` 512 MB; compaction's small file is under 75% of target.
  <https://iceberg.apache.org/docs/latest/configuration/>,
  <https://iceberg.apache.org/docs/latest/spark-procedures/>
- Athena: "the overhead of the columnar file format outweighs the benefits"; "more than 1000
  files in a partition"; "too many partition keys can result in fragmented datasets".
  <https://docs.aws.amazon.com/athena/latest/ug/performance-tuning-data-optimization-techniques.html>
- BigQuery: 10,000 partitions per table; cluster instead below about 10 GB a partition.
  <https://docs.cloud.google.com/bigquery/docs/partitioned-tables>
- Windows paths (260) <https://learn.microsoft.com/en-us/windows/win32/fileio/maximum-file-path-limitation>;
  case <https://learn.microsoft.com/en-us/windows/wsl/case-sensitivity>; OneDrive (300,000 items)
  <https://support.microsoft.com/en-us/office/restrictions-and-limitations-in-onedrive-and-sharepoint-64883a5d-228e-48f5-b3d2-eb39e07630fa>;
  Dropbox (300,000 files) <https://help.dropbox.com/accounts-billing/space-storage/file-storage-limit>.
- R2 pricing <https://developers.cloudflare.com/r2/pricing/>.
- Digests: Kamu ODF RFC 002, logical data hashes <https://docs.kamu.dev/odf/rfcs/002-logical-data-hashes>;
  datom <https://cran.r-project.org/web/packages/datom/vignettes/design-version-shas.html>;
  Hugging Face, Parquet CDC <https://huggingface.co/blog/parquet-cdc>.
- FAT32's per-folder limit (about 65,534 entries) is from secondary sources; not confirmed on a
  Microsoft page.

A worked case (`example-workbench`'s market cache, 2026-12-05): `example-workbench`
`.devnotes/projects/07-synthetic-options/storage-field-study.md`.
