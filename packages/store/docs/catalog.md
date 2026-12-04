# The catalog

One row per published version, written last, never rewritten. It lives where its readers are:
a table in a one-machine store's SQLite file (`SQLiteCatalog`), Postgres when shared across people
or machines (a backend added when market-store adopts the library; its Neon registry is the
model).

- **Every row keeps the version's whole manifest**, so a one-file version (a weekly block among
  thousands) needs no sidecar file: the row is its manifest. A multi-file version also has its
  `manifest.json` beside the files; the row records that file's sha.
- **`register`** is idempotent: the same entry again does nothing; a different manifest sha or
  location for a published version raises `Published`.
- **`SQLiteCatalog` writes in the caller's connection**, so a store registers a version in the
  same transaction as the rows it describes; a rollback takes the row with it.
- **`retire`** marks a version retired. Its row stays as history; names cannot point at it.
