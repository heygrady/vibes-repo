# Image shards

`vibes_store.image_shards` keeps images as WebDataset `.tar` shards with a Parquet index, never as
loose files (ADR 0005). `write_image_shards` writes a finished set and `ImageShardReader` reads it.
`ImageShardCache` is a cache that grows run by run, one segment folder at a time.

## A cache's size limit

- **The number lives in the cache's `asset.json`** (`budget_gib`, or `budget` as text).
  `record_budget(folder)` reads the nearest record at or above a folder, as the storage doctor does.
- **`cache.trim(max_bytes)`** drops whole segments, least recently used first, until the cache fits.
  `trim_caches([a, b], max_bytes)` does it for caches that share one budget.
- **A dry run** (`dry_run=True`) returns the same `TrimPlan` and deletes nothing.
  `plan_trim(roots, max_bytes)` does so without opening the caches, so it costs no memory.
- **A run never loses what it needs.** Segments this process wrote, read or found a key in stay.
  When they alone pass the limit, `plan.after` is over it: stop adding, and trim at the next start.
- **Last use** is the newest time on the segment folder or its files. The cache stamps the folder on
  the first read and at most every ten minutes after.
- **A killed trim** leaves a `.trim-` folder, which no cache reads. The next trim deletes it, and
  deletes a half-written segment more than a day old.
- **Another process's trim** can drop a segment this one has open. Reading it is then a miss.

`compact(keep)` rewrites the whole cache as one segment and drops the keys `keep` rejects. It holds
every kept image in memory: use it for a small cache after a key change, never to meet a limit.
