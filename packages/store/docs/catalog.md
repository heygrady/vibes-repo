# The catalog

One row per published version, written last, never rewritten. It lives where its readers are:
a table in a one-machine store's SQLite file (`SQLiteCatalog`), Postgres when shared across people
or machines (`PostgresCatalog`, the `postgres` extra; a workbench repo's Neon registry is the model).
Both pass the same conformance suite; the Postgres one runs when `VIBES_STORE_TEST_PG` names a
development database, in a schema it makes and drops.

- **Every row keeps the version's whole manifest**, so a one-file version (a weekly block among
  thousands) needs no sidecar file: the row is its manifest. A multi-file version also has its
  `manifest.json` beside the files; the row records that file's sha.
- **`register`** is idempotent: the same entry again does nothing; a different manifest sha or
  location for a published version raises `Published`.
- **Both write in the caller's connection** (`PostgresCatalog` takes a psycopg connection;
  pooled URLs need `prepare_threshold=None`), so a store registers a version in the
  same transaction as the rows it describes; a rollback takes the row with it.
- **A store with a domain-shaped registry implements `Catalog` over its own table** (a workbench repo's
  registry is keyed by vendor, underlying and block, which its readers query by) and proves it
  with `testing.catalog`. The library's tables are for stores without one; a generic table that
  loses the columns readers use would be worse, not more consistent.
- **`retire`** marks a version retired. Its row stays as history; names cannot point at it.
