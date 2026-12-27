# Remote: publish a version to a blob store, fetch it back

`vibes_store.remote` is the shared way for a dataset to put its live versions on a remote blob
store (Cloudflare R2, or any S3) and register them in a catalog, so a reader that does not have a
version locally can fetch it, checked against its manifest. A store with its own block keys,
fetch log and products (a workbench repo's market-store) keeps those; this is the part they share.

## API

- `Blobs` (protocol): `put(key, source)`, `get(key, target)` (raises `KeyError` if missing),
  `exists(key)`, `list(prefix)`. Keys are `/`-separated; `..` and empty parts are refused.
- `DirBlobs(root)`: a folder as a bucket, for tests and mounted drives.
- `S3Blobs(fs, bucket, base="")` and `S3Blobs.from_env(env, bucket_var="R2_DATA_BUCKET")`
  (`vibes_store.remote.s3`, extra `vibes-store[s3]`): `pyarrow.fs.S3FileSystem`, the client
  market-store's `r2.py` uses. `from_env` reads `CLOUDFLARE_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY` and the bucket name; a missing variable is reported by name, never by
  value. Pass your own `fs` instead to bring other credentials. It never creates a bucket.
- `publish(version_dir, manifest, blobs, catalog, prefix, *, workers=8) -> Entry`
- `fetch(dataset, version, catalog, blobs, dest, *, workers=8) -> Manifest`
- `location(prefix, dataset, version)`: `<prefix>/<dataset>/<version>`, the catalog entry's
  `location`. Objects are `<location>/<file path>` and `<location>/manifest.json`.

## Publish

1. The manifest given must be the bytes of `version_dir/manifest.json`, and the files must match
   it, else `Damaged`.
2. The catalog already has the version with the same manifest sha and location: return that entry,
   upload nothing (re-publishing is a no-op). A different manifest or location: `Published`;
   versions are immutable.
3. Upload every file, `workers` at a time; each object is read back and its sha256 checked against
   the manifest (`Damaged` on a mismatch). Then `manifest.json`, last.
4. Only then `catalog.register`. A failure at any step leaves the catalog untouched, and
   publishing again resumes (objects of one version are overwritten with the same bytes).

Any `Catalog` works: `PostgresCatalog` for shared use, `SQLiteCatalog` for one machine.

## Fetch

`fetch` takes a published (not retired) version from the catalog, downloads `manifest.json` and
every file into `dest.partial`, checks the manifest against the catalog's sha and the files
against the manifest, then renames to `dest`. Any mismatch or missing object raises `Damaged`,
and the partial folder is removed; `dest` is never visible half-made. An existing `dest` raises
`Published`, so the caller checks local first and fetches only when the version is not there.

## Decisions

- **`workers=8`** is market-store's upload concurrency (its blocks are small and many, each a few
  round trips). It is a parameter, not a rule; one big file gains nothing from more.
- **Read-back verification** downloads each object once after upload (R2 does not charge egress).
  It is how the sha is checked on the remote's copy, not just the local one.
- **No bucket management, no deletes, no overwrite of a registered version.**

## Tests (`tests/test_remote.py`)

Round trip byte-identical; an interrupted publish registers nothing and resumes; a corrupted,
missing or swapped blob is refused on fetch and leaves nothing; a lossy upload is caught before
registering; re-publishing is a no-op; a different manifest is refused; an unknown, retired or
already-present version is refused on fetch. A live R2 round trip runs only with
`VIBES_STORE_TEST_R2=<prefix>` (writes under that prefix of the bucket the environment names),
and is skipped otherwise.
