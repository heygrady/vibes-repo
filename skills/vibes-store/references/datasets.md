# Datasets: schema, versions, manifest, time

The generic half of vibes-model's `layer-store` (versions and names, lifecycle), with stock-vibes'
contract rules and label-dataset's manifest, as one shape. Corpus specifics (layer packages,
views as ids, the adoption phases) stay in `layer-store`.

## Schema

- One Arrow schema per dataset, in the owning package's code; the same table in its `docs/`.
- **Meaning changes get a new dataset name. Added columns are a minor version.** A change to the
  grain or the identity is a major version, with an ADR in repos that keep them.
- Readers check `schema_version` and refuse one they do not know.

## Versions and names

- **A version is minted once and never rewritten.** Its identity is the sha256 of each file; a
  path may also carry a human version (`v14`, `r3`, `block=2024-W23`).
- **Names move, versions do not.** A name (`current`, `next`) points at one version, and every
  move is a history row with its reason.
- **Readers resolve a name once and pin the version**; a run records what it read (stock-vibes'
  `MarketPin`, a block id to its digest). A name in a query is a bug.
- Retention: what a name or a live pin points at stays; the rest retires by `disk-upkeep`.

## The manifest

One `manifest.json` beside each published version (football-scans' layer manifest is the base):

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
contract already lists every block with its digest in a registry (stock-vibes), that registry is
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
   and every write path refuses it (football-scans' `assert_writable`).
5. **Promote** a name, with a history row.
6. **Serve** through the owner's reader.
7. **Retire** by `disk-upkeep`, after no reader reads it.

## Files

- zstd; sorted by the read key; row groups sized so a typical read touches one or two.
- Few large files, not many small ones (aim for 100 MB to 1 GB per file where data allows).
- Hive-style folders only for columns readers filter on.
