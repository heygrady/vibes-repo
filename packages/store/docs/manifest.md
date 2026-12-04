# The manifest

One `manifest.json` beside each published version of a dataset says what that version is made
of. It is the shape in the `vibes-store` skill (`references/datasets.md`, "The manifest").

## What it holds

| Key | Holds |
| --- | --- |
| `manifest` | `vibes-store/1`: this shape. A store that still reads older versions tells them apart by it (`is_current`) |
| `dataset`, `version` | the dataset's name and this version's id |
| `schema_version` | the dataset's schema version; readers refuse one they do not know |
| `code` | `{package, commit, path?, dirty}`: what wrote it |
| `inputs` | pinned versions it was built from: `{dataset, version, sha256}`, the sha of that version's manifest |
| `files` | `{path, sha256, bytes, rows?}` per data file, paths relative to the folder, sorted; then the store's own keys per file (`FileEntry.extra`), which may not shadow these |
| `sort` | the read key the files are sorted by |
| `created_at` | ISO 8601 in UTC with `Z` |
| anything else | the store's own keys (`extra`), after the shared ones; they may not shadow them |

## How it behaves

- **Written once.** `write` refuses a folder that already has a manifest (`Published`): a fix is a
  new version. It writes a temp file and renames it, and returns the sha256 of the bytes it wrote.
- **Deterministic bytes.** The same `Manifest` always gives the same bytes (fixed key order, two
  spaces, a final newline), because catalogs and readers pin the sha of those bytes.
- **Strict reading.** `read` accepts only this shape and names what is missing; older shapes are
  the store's own business until it migrates them.
- **Verifying.** `verify` lists missing files and size or sha mismatches; an empty list means the
  version is whole.
- `describe` builds the file entries from a folder (sha, size, and rows from Parquet footers,
  which needs pyarrow; other files have no rows).
