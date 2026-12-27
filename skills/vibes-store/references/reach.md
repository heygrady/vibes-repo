# Reaching each store

Every recipe below was run against **DuckDB 1.4.2** (Python `duckdb==1.4.2`, Node
`@duckdb/node-api@1.4.2-r.1`) on 2026-12-04, over `example-workbench`'s market cache, its R2 bucket and a
public Hugging Face dataset and a Neon dev branch, except where it says **not yet run**. A repo on another version
re-runs the recipes it uses before relying on them.

## Install and pin

- Python: `duckdb==1.4.2` in the owning package's dependencies (exact pin); pyarrow beside it.
- TypeScript (Node): `@duckdb/node-api` at the matching `1.4.2-r.N`. Cloudflare Workers and the
  browser do not run DuckDB: read small exports with `hyparquet` instead (no DuckDB-wasm until a
  dashboard query needs it).
- Both go through the repo's dependency age gate.
- Extensions (`httpfs`, `sqlite_scanner`, `postgres_scanner`) download on first use. A worker
  without network gets them installed ahead (`INSTALL httpfs; INSTALL sqlite; INSTALL postgres;`
  in its image), and sets `autoinstall_known_extensions=false` so a missing one fails loudly.

## Local Parquet

```python
import duckdb

con = duckdb.connect()  # in memory; a reader needs no file
rows = con.sql(
    "select underlying, count(*) from read_parquet(?, hive_partitioning=true) "
    "where underlying = 'VIX' group by 1",
    params=[f"{root}/daily-bars/*/*/*/*.parquet"],
).fetchall()
table = con.sql("select * from read_parquet(?)", params=[path]).fetch_arrow_table()  # Arrow out
```

- `hive_partitioning=true` turns `vendor=x/underlying=Y/` folders into columns, and a filter on
  them skips files.
- Arrow in: a pyarrow table in a Python variable can be queried by its name (`select ... from
  table`), no copy.

```ts
import { DuckDBInstance } from "@duckdb/node-api";

const con = await (await DuckDBInstance.create(":memory:")).connect();
const reader = await con.runAndReadAll(
  `select underlying, count(*)::int n from read_parquet('${glob}', hive_partitioning=true) group by 1`,
);
reader.getRowObjectsJson();
```

## Writing Parquet

```python
con.sql(f"copy ({query}) to '{tmp}' (format parquet, compression zstd, row_group_size 100000)")
os.replace(tmp, final)  # temp, verify, rename
```

- Sort by the read key before writing (`order by` in the query) so row-group statistics skip.
- Check what was written with `parquet_metadata(path)` (compression, row groups) and the sha256
  of the file, which goes in the manifest.

## SQLite (working stores)

```python
con.sql(f"attach '{db}' as ws (type sqlite, read_only)")
con.sql("select count(*) from ws.versions")
```

Readers attach `read_only`. The owner's code writes through `sqlite3` with WAL, not through
DuckDB. Same in Node (`attach '...' as ws (type sqlite, read_only)`, verified).

## R2

```python
con.execute(
    "create secret r2 (type r2, key_id ?, secret ?, account_id ?)",
    [env["R2_ACCESS_KEY_ID"], env["R2_SECRET_ACCESS_KEY"], env["CLOUDFLARE_ACCOUNT_ID"]],
)
con.sql(f"select count(*) from read_parquet('r2://{bucket}/market/blocks/.../*.parquet')")
```

The secret is a session secret (`duckdb_secrets()` shows `persistent = false`); the values are
bound parameters, never pasted into SQL text. Readers get a read-only token.

## Hugging Face

```python
con.sql("select * from 'hf://datasets/<org>/<repo>@<revision>/data/train.parquet'")
```

Ran against a public dataset. Private repos need a token: `create secret hf (type huggingface,
provider credential_chain)` reads the `hf auth login` token (**not yet run** against a private
repo). Pin a revision in the path; a branch name in a query is a bug.

## Neon Postgres (read-only)

```python
from urllib.parse import urlparse

u = urlparse(env["DATABASE_URL"])
con.execute("install postgres; load postgres")
con.execute(
    "create secret pg (type postgres, host ?, port ?, user ?, password ?, database ?)",
    [u.hostname, u.port or 5432, u.username, u.password, u.path.lstrip("/")],
)
con.sql("attach '' as neon (type postgres, secret pg, read_only)")
```

Verified: the secret binds its values, and `duckdb_databases()` shows `neon` as `readonly`.
Writes go through the app's own code and migrations, never DuckDB. Use a Neon branch, never the
main branch's data, for analysis.

## Secrets

- Values live in `.env` and `.env.local` (both gitignored; the Neon CLI writes a branch's
  connection strings to `.env.local`, so a loader reads both, the later file filling what the
  first leaves empty) or the keychain (`gh-repo`), read into the process.
- DuckDB gets them through a session `CREATE SECRET` with bound values. **Never
  `CREATE PERSISTENT SECRET`**: it writes the key unencrypted under `~/.duckdb`.
- A connection string or key never goes in a manifest, a log, a ticket, a PR or an error message:
  redact before printing anything a failed connect returns.
- CI holds them as repository secrets; workers get read-only ones.
