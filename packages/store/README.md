# store

The vibes data store policy in code (`vibes-store` skill): what every repo's store package
shares.

## What's here

- `vibes_store.manifest`: the dataset manifest (`Manifest`, `Code` with `from_git`, `Input`,
  `FileEntry`; `write` once, `read`, `is_current`, `verify`, `describe`): [docs](docs/manifest.md)
- `write_version`, `check_version`, `copy_version`: a multi-file version, whole or not at all:
  [docs](docs/version.md)
- `Catalog`, `Entry`, `SQLiteCatalog`, `PostgresCatalog` (`postgres` extra): one row per
  version, the manifest kept in it:
  [docs](docs/catalog.md)
- `remote.publish`, `remote.fetch`, `Blobs`, `DirBlobs`, `S3Blobs` (`s3` extra): a version to an
  S3-compatible bucket and back, checked against its manifest: [docs](docs/remote.md)
- `SQLiteNames`, `Move`, `Pin`: names that move with a reason; what a run read:
  [docs](docs/names.md)
- `vibes_store.drive`: one Google Drive volume (`DriveVolume`: a mount or an rclone remote;
  `exists`, `ls`, `read_bytes`, `write_bytes`, `copy_in`/`copy_out`, `parity`, `wait_for_mount`) and
  `vibes_store.drive_sa.ServiceAccountReader`, the read-only by-file-id reader: [docs](docs/drive.md)
- `vibes_store.homes`: product homes from the repo's `storage/homes.json` (`home(name)` for this
  machine, `record`, `mirrors`, `check`; no fallbacks): [docs](docs/homes.md)
- `vibes_store.cache`: `.archive/<path>` read from Drive on request into a budgeted folder
  (`fetch`, `missing`, `file`, `status`, `evict`): [docs](docs/cache.md)
- `vibes_store.image_shards`: image corpora as `.tar` shards with a Parquet index, and
  `ImageShardCache`, a cache of them with a size limit: [docs](docs/image-shards.md)
- `StoreError` and `ManifestError`, `Published`, `Damaged`, `PinMissing`, `SchemaUnknown`
- `vibes_store.testing`: the conformance suite a store's tests run: [docs](docs/conformance.md)
