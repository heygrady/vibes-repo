# Writing and copying a version

A version of several files (a layer package, a label dataset) is written and copied so that a
reader never sees half of one and a published one is never rewritten.

- **`write_version(folder, fill, dataset=, version=, schema_version=, code=, ...)`**: `fill`
  writes the data files into `<folder>.partial`; the manifest is built from them (every file but
  the manifest and `asset.json`), written, checked, and the folder renamed into place. Returns the
  manifest and the sha256 of its bytes, which the store records in its catalog. An existing folder
  raises `Published`; a partial left by a failed attempt is cleared first. `file_extra(entry)`
  adds a store's own keys per file (a partition's table or source range).
- **`check_version(folder, expected_sha=None)`**: every file against the manifest, and the
  manifest against the catalog's sha when given. Raises `Damaged`.
- **`copy_version(src, dst, asset=None)`**: a checkout or a push to the archive, through
  `<dst>.partial`, checked, then renamed. `asset` replaces the copy's `asset.json`, since a
  checkout has its own designation and lease (`local-upkeep`).
- **`Code.from_git(package, cwd)`**: the commit a writer runs at, dirty when its tree has
  changes, for the manifest's `code`.
