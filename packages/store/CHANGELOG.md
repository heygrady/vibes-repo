# vibes-store

## 0.17.0 (2026-12-26)

### Features

- feat(store): evict a path you are done with, small files last, packs checked without unpacking (6df0e70)
- feat(store): a fetch inside a packed folder brings only the paths asked for (ddbceb2)

### Performance

- perf(store): a pack's index is read once, and a test no longer reads this Mac's free space (5a408cd)

## 0.16.1 (2026-12-26)

### Fixes

- fix(store): a change elsewhere in a pack no longer stops a fetch, and asset.json is never one (a75d9f0)

## 0.16.0 (2026-12-26)

### Features

- feat(store): a mounted Drive copies many files at a time, and only the ones named (9e7e1f0)

## 0.15.1 (2026-12-26)

### Fixes

- fix(store): evict proves files from one listing of Drive, and looks inside packs (68d2728)

## 0.15.0 (2026-12-26)

### Features

- feat(store): one file command takes several folders, four at a time (4064c05)
- feat(store): a fetched folder can be held until a day (32d82c1)

## 0.14.0 (2026-12-25)

### Features

- feat(store): cache commands on different folders run side by side (c48ef01)

## 0.13.0 (2026-12-25)

### Features

- feat(vibes-store): a folder that holds only part of what drive has is never taken for whole (273544a)
- feat(vibes-store): a cached folder may have its home elsewhere on drive (15972be)
- feat(vibes-store): the cache module is public, with a report of what it holds (1c37823)
- feat(vibes-store): file what programs wrote into the cache, and never a rom (e7a528d)

## 0.12.0 (2026-12-25)

### Features

- feat(vibes-store): a drive-backed folder with a budget: fetch, file, status and evict (e1295ad)

## 0.11.0 (2026-12-22)

### Features

- feat(store): image shard caches keep a size limit, least recently used first (018df10)

## 0.10.1 (2026-12-18)

### Fixes

- fix(store): python -m vibes_store.homes runs without a RuntimeWarning (f8fe90f)

## 0.10.0 (2026-12-18)

### Features

- feat(store): vibes_store.homes, product homes from storage/homes.json (b51ff40)

## 0.9.0 (2026-12-18)

### Features

- feat(store): drive ls takes include and md5 hashes; move_in moves a local tree to Drive (a4fa1f5)

## 0.8.0 (2026-12-18)

### Features

- feat(store): vibes_store.drive, one Drive volume over a mount or rclone, and a read-only SA reader (c329ab2)

## 0.7.0 (2026-12-18)

### Features

- feat(store): ImageShardCache, an appendable segmented image cache over WebDataset shards (2f7dfc1)

### Fixes

- fix(store): ImageShardCache is thread-safe and keeps the buffer readable during a flush (68eff5e)

## 0.6.1 (2026-12-17)

### Fixes

- fix(store): image shard reads seek to the member instead of scanning the tar (d1f1889)

## 0.6.0 (2026-12-16)

### Features

- feat(store): add WebDataset .tar shard + Parquet index image store helper (1315cbe)

## 0.5.1 (2026-12-05)

### Fixes

- fix(store): requires-python >=3.13 (80731ce)

## 0.5.0 (2026-12-05)

### Features

- feat(store): publish and fetch versions through a remote blob store (8f4a02b)

## 0.4.0 (2026-12-04)

### Features

- feat(store): the conformance suite takes a store's own sample manifests (e582f6c)

### Fixes

- fix(store): install on every repo's Python, 3.14 included (5304733)

## 0.3.0 (2026-12-04)

### Features

- feat(store): add per-file extras and a Postgres catalog (749c034)

## 0.2.0 (2026-12-04)

### Features

- feat(store): library v1, versions, catalog, names, pins, conformance (bf39c71)

## 0.1.0 (2026-12-04)

### Features

- feat(store): vibes-store package with the dataset manifest (453ced0)
