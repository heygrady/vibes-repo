# Moving data: publishing, sharing, workers, budgets

## Publishing

- **Explicit, never a side effect of a read.** A fetch fills the local cache; a publish is its
  own command.
- **Order**: write locally, verify, copy to the archive (the record), then to R2 or Hugging Face
  if the sharing class allows, then the registry row (Neon or SQLite) last, so a reader never
  sees a version whose bytes are missing.
- **Verify a copy before its source goes** (sha, or count and size on a slow drive).
- Raw responses are kept as received, compressed, on the archive, and never re-derived in place.

- **A store uses `vibes_store.remote`** (`publish`, `fetch`; package `docs/remote.md`) when its
  versions are whole datasets or files that readers on other machines fetch by name: it uploads,
  checks each object against the manifest, registers last, and fetches into a temp folder before
  it is visible. A store whose objects are keyed by its own domain (market-store's blocks by
  digest) keeps its keys and may still use `Blobs` and `S3Blobs`.

## Backups and transfers

- **Copy immutable things once.** A published version is copied to the archive and a worker once,
  verified by its manifest; rsync skips unchanged files; nothing is rewritten.
- **List what a job really reads before syncing anything whole** (`example-ml`: one smoke job
  read a 24 GiB replica).
- **The archive's copy of a working store is rare**, an online backup at a release or as a
  compaction's source, not a sync. The record is the published files plus registry exports.
  Over USB, `sqlite3_rsync` lost to a whole backup (`example-ml`: 64 minutes against 17; and a
  replica that was not byte-identical). Retry it only from a fast disk, with a logical verify.
- **Registries are exported at every publish** (small JSON or Parquet beside the files), so the
  record never depends on the working file.
- **Verify in proportion**: a copy whose sha was read back gets a spot check, not a full pass
  crawling a slow drive.
- **File backups copy a changed file whole** (Time Machine): keep the working store small and
  exclude caches and checkouts by designation.

## Where the catalog lives

The catalog (registry) lives where its readers are:

- **One machine's store**: a table in the store's SQLite working store, written in the same
  transaction as the data it describes, and exported at every publish (Parquet or JSON beside the
  published files), so the record never depends on the working file (`example-ml`'s block-store).
- **Shared across people or machines**: Postgres (Neon), written only by the store's code
  (`example-workbench`'s market-store).

Either way it sits behind the library's `Catalog` interface, so readers do not care which. A
store whose registry has domain columns its readers query (vendor, underlying, block) keeps that
table and implements the interface over it; the library's own tables are for stores without one.

## Sharing classes

Every dataset's source has one, written in the repo's source register (`example-workbench`:
`docs/text-sources.md`, ADR 0013):

| Class | May go to |
| --- | --- |
| `shared` | every store the team uses: R2, Neon, the archive, private HF |
| `personal` | the licensee's own machine and tiers only; never shared results |
| `excluded` | nowhere; not fetched |

A derived dataset takes the strictest class of its inputs.

## Workers

Workers are compute, never a record. Their output returns through a publish.

- **Sync host on Tailscale** (the 5090): a leased checkout from the archive or HF
  (`local-upkeep`); jobs read local Parquet.
- **RunPod, GitHub Actions**: read by URL from R2 or `hf://` with a read-only secret; write only
  to a scratch prefix or a job artifact. A publisher with the write token promotes it.
- **Cloudflare Workers and the browser**: no DuckDB. Serve from Neon or a small Parquet or JSON
  export read with `hyparquet`.
- Read products where they are; do not assemble per-worker bundles of copied rows. A `.duckdb`
  hand-off is allowed, opened read-only and deleted with the job.

## Budgets

- Each repo's `docs/storage.md` states a budget per store it uses: the internal disk floor and
  `.local/`, the archive, R2 bytes and writes, Neon bytes, private HF storage. The numbers are
  the repo's, each with its reason (a plan's free tier, a disk's size); this skill sets none.
- A report command (`storage:status`) prints use against each budget. Going over is a review,
  like any spend; anything billable needs the human's go-ahead with the estimate first.
