# Proposal: vibes-store, one policy for how every vibes repo stores, reads and moves data

Status: decided 2026-12-04; written up as the `vibes-store` skill (`skills/vibes-store/`). Track:
[standards](../../tracks/standards.md). Ticket:
[261203-standards-store-policy](../../tickets/closed/261203-standards-store-policy.md).

## Decisions (heygrady, 2026-12-04)

- **The frame changed.** "I guess I'm seeing that 'only duckdb' is not a good policy because we
  need exceptions ... The goal is to make it our policy to manage our data properly." So the
  policy is managing every dataset the same way (owner, schema, versions, manifest, as-of time,
  sharing class, pins), with **a tool per job**: Parquet at rest, DuckDB as the default for
  querying and transforming, Arrow in memory and pyarrow for measured hot paths, SQLite for
  working stores, Neon Postgres for app data and shared registries. Section 2.1's "DuckDB is the
  engine" reads as "DuckDB is the default query engine", not the only tool.
- **Section 5's recommendations, all accepted** ("Sure", then "Yes. This seems right"): 1 as
  reframed above; 2 a `vibes-store` skill in vibes-repo, the layer format staying in
  vibes-model; 3 `.duckdb` only as scratch or hand-off; 4 no helper package yet; 5 HF checkout
  for long jobs, `hf://` for ad-hoc reads; 6 hyparquet or exports, no wasm yet; 7 football-scans'
  manifest as the base; 8 `available_at` only for as-of datasets; 9 DuckLake not yet; 10 Neon read
  through DuckDB read-only; 11 `duckdb==1.4.2` pinned everywhere.
- Section 6's unverified recipes were run on 2026-12-04 against DuckDB 1.4.2 (local, Parquet
  writes, Arrow, SQLite, R2, public `hf://`, Neon read-only; Python and Node); the results are in
  `skills/vibes-store/references/reach.md`.

## The owner's words (2026-12-03)

> "vibes-store would define how we work with stores broadly. This would establish the policy.
> Like, 'we use duckdb' helps drive the use of arrow (which duck db uses) when also implying the
> other best practices that duck db enables. We should do this in parallel to ensure we're build
> consistent skills for on-spec datasets. There are some skills about this in vibes-model for
> model and daset publishing on hf and management in packages as well as how label miners are
> create and calibrated and managed as code. This is an area where we can often make mistakes and
> duckdb establishes a more consistent policy for how we store and manage our data."

Stores named: parquet; sqlite; postgres-neon; r2-cloudflare; archive (usb, nas), local, worker
(tailscale, cloudflare, runpod, github actions, etc). "stock-vibes is pretty good on this front
but it's also a gap"; tecmo is "pretty messy", football-scans "pretty clean". Already settled:
DuckDB is about one consistent policy, not speed (stock-vibes' replay is slow for its own
reasons and already holds Arrow in memory).

## In one paragraph

Every dataset is **Parquet files** with a declared schema, read and written through **DuckDB**
(Python and TypeScript), held in memory as **Arrow**. Files are append-only and identified by
sha256; a small `manifest.json` says what a version is made of. **SQLite** is the working store
for registries and work in flight; **Neon Postgres** is shared metadata; **R2**, **Hugging Face**
and the **archive** are where Parquet lives when it is shared, official or cold; **local** and
**workers** hold checkouts with leases. One new skill, `vibes-store`, in vibes-repo owns the
policy, and the existing upkeep skills keep the lifecycle. Most of this already exists, written
down in pieces in four repos; the proposal is mainly to gather it, fix the one engine, and close
the gaps.

## 1. Inventory: what exists, where it diverges

Counts are file counts from a grep of `packages/ tools/ apps/` (`.py` and `.ts`, tests included)
on 2026-12-03: indicative, not exact. Evidence for each row is in the pointers.

| | stock-vibes | football-scans | tecmo-super-bowl | vibes-model |
| --- | --- | --- | --- | --- |
| Dataset format | Parquet (zstd), pyarrow, blocks per dataset, underlying, ISO week | Parquet layer packages (published), one SQLite working store | JSONL (1,042 files mention it), SQLite (94), CSV (144), pickle or joblib (93), Parquet (25) | JSONL ledger, Parquet per split, layer packages |
| DuckDB | none; ADR 0003 says "when a query outgrows" Arrow | `block-store` (`duckdb==1.4.2`, `layer_package/reader.py`), `rapid-coverage` (in-memory over `parts/*.parquet`) | one file: `player-ratings-model` writes `inputs.duckdb` for workers | named in `layer-store` as the scan and join engine, not the working store |
| Versioning | digest (sha256 of the Parquet file), append-only, pins in run manifests | `manifest.json` per build with sha256 per file, `schema_version`, write guard | per-stage conventions, promotion snapshots by hard link (`database/*-prev-<stamp>`) | `manifest.json` per dataset version; snapshots with `sha256.txt` |
| Timestamps | `event_at` and `available_at` required, UTC, refused if missing | per column | per package | `labelled_at`, `built_at`, `published_at` |
| Shared tier | R2 by digest plus Neon registry | HF (models, labels), archive as the record | HF cache, archive | HF for models and label datasets |
| Policy written | ADRs 0003, 0008, 0013, contract `market-cache` 1.4, `data-pull` skill | `block-store/docs/store-policy.md`, `layer-packages.md`, `docs/storage.md` | `docs/storage.md` (designations), `local-paths` guards | `layer-store`, `label-dataset`, `model-package/references/data-access.md` |

### stock-vibes: good, with a gap

- Good: one owner (`packages/market-store`); Parquet everywhere; blocks named the same in every
  tier (`docs/contracts/market-cache.md`, "Tiers"); append-only, digest identity, pins that replay
  exact bytes; point-in-time columns as a contract; a sharing class per source
  (`docs/text-sources.md`, ADR 0013); budgets with numbers (ADR 0008).
- Gap 1: the engine is a deferred maybe. ADR 0003: "DuckDB over Parquet (locally or from R2) when
  a query outgrows that". R2 is reached with `pyarrow.fs.S3FileSystem` (`r2.py`); no SQL reader
  exists, so the TypeScript side (`apps/dashboard`) has no declared way to read blocks.
- Gap 2: the budget check is a promise. ADR 0008: "a `yarn storage:status` report is still to
  build"; `data-pull` step 6 does it by hand through MCP servers.
- Gap 3: the manifest is the contract prose plus a registry row; no `manifest.json` per
  dataset, so schemas live in each vendor package's code and the contract's table.
- Gap 4: SQLite holds the fetch log and rate-limit buckets (`fetch_log.py`, `rate_limit.py`).
  That is the right use (ADR 0008: "SQLite only for local bookkeeping"), so no gap, only to keep.

### football-scans: clean, and what makes it clean

- **One owner and a written policy with measurements.** `packages/block-store/docs/store-policy.md`
  has bytes per table and per layer, a budget and provisional rules the owner reviews.
- **Immutable published builds with a manifest.** `docs/layer-packages.md`: `manifest.json`
  (`schema_version`, `sort`, `compression`, `files` with `sha256`, `bytes`, `rows`, `builder`
  commit) next to `asset.json`; a write guard (`db.assert_writable` raises `PublishedBuild`).
- **A declared lifecycle**: plan, write, audit, publish, promote, serve, retire (`layer-store`).
- **Every large folder has a record**, a designation and a lease, checked by the storage doctor
  (`docs/storage.md`, `local-upkeep`, `archive-upkeep`).
- **DuckDB is already the SQL reader** over packages (`layer_package/reader.py`, `rapid-coverage`).
- Still not clean: a 32 GiB SQLite working store (`store-policy.md`), 136 files that import
  `sqlite3`, 454 that mention JSONL, 99 that save `.npy`, skip views that copy rows. Those are the
  migration `layer-store` already plans; "clean" here means policy and ownership, not size.

### tecmo-super-bowl: messy, and what makes it messy

- **No store owner; many stores.** `docs/storage.md` is a table of about 15 GiB of
  `.local/cache/*` folders, many of them hot SQLite files that are datasets in practice
  (`claim-relevance-embeddings` 7.1 GiB "keep (hot SQLite)", `project-46/search-index.sqlite3`,
  `project-47`, `scouting-page-policy`, `prediction-store`). A SQLite file is used as a dataset,
  a cache, an index and an app database alike.
- **Formats by habit**: JSONL in 1,042 files, pickle or joblib in 93, CSV in 144, SQLite in 94,
  Parquet in only 25, one `.duckdb` hand-off (`player-ratings-model/.../hybrid_inputs.py`).
- **Paths are policed instead of reads being owned.** `packages/local-paths` is a Deno and Python
  package of guards, codemods and allow-lists (`archive_link_literals.json`,
  `legacy_locator_readers.json`, `local_roots_guard_test.ts`): the symptom of data read from
  literal paths all over the repo.
- **Retention by table, not by record.** The designations are one tracked table (the
  `asset.json` ceremony came later and is partial); promotion snapshots are hard-link folders
  (`database/unified-player-data-prev-<stamp>`).
- Context: much of tecmo's pipeline code moved to football-scans (the banner in `docs/storage.md`,
  2026-12-01), so a big migration there is poor value.

### vibes-model: the policy exists, in four places

- `layer-store` (tiers, words, versions, engines, backups, budget), `label-dataset`
  (`references/storage.md`: JSONL ledger, Parquet builds, `manifest.json`, dated snapshots with
  `sha256.txt`), `model-package/references/data-access.md` (read in batches, no shadow copies,
  bounded memory), `label-rig` (runs, usage, diagnostics folders).
- Divergence inside it: three manifest shapes (a label dataset's, a layer package's, a model
  annotation layer's); `layer-store` says DuckDB is for scans and joins, not point reads and not
  the working store, which the new policy must keep (open question 1).
- Its AGENTS.md lists `layer-store` among product skills, but `.agents/skills/` there has no link
  for it (nor for `model-blindspots`, `whoops-doctor`, `deberta`): consumers get it by linking,
  vibes-model itself does not load it.

### vibes-repo: the lifecycle half

`local-upkeep`, `archive-upkeep`, `disk-upkeep` (asset record, leases, designations) and
`toolchain/references/storage.md` say where things live and when they go. They say nothing about
what format a dataset has or how it is read: the gap this proposal fills. The record's `record`
field already names `hf:<repo>@<rev>`, `archive:<path>`, `github:<repo>`, `external:<who>`, `this`.

## 2. The proposed policy

### 2.1 The three choices

1. **DuckDB is the engine** for reading and writing datasets, in Python (`duckdb`) and TypeScript
   (`@duckdb/node-api` on Node). It is the one SQL dialect over Parquet files, SQLite files,
   Postgres and remote object stores, so a query written against a local folder runs unchanged
   against R2 or Hugging Face.
2. **Arrow is the in-memory format** between steps (DuckDB reads and returns Arrow without a
   copy; pyarrow and polars share it). A step hands a table to the next as Arrow, not as a pickle,
   a CSV, or a pandas frame saved to disk.
3. **Parquet is the file format** for every dataset: typed columns, zstd, immutable files. JSONL
   stays for append-only ledgers a human reads (label-dataset's reasoning stands) and for raw
   responses as received; both are converted to Parquet for readers.

What that implies (the "other best practices" the owner meant), all mainstream:

- Schemas are explicit and typed, declared once, and carried in the file.
- Hive-style partition paths (`dataset/vendor=x/underlying=Y/block=...`), which DuckDB reads with
  `hive_partitioning`, which stock-vibes already uses.
- Predicate and column pushdown replace "load it all then filter" (`data-access.md` rules 1 to 3).
- Few large files, not many small ones (ADR 0008; `layer-store`).
- Reads never need a server; the same file is read by a laptop, a RunPod pod and CI.

**Exceptions need a measurement, written beside the code.** The two that exist today: point
reads (a page of a layer package) stay on pyarrow with a cached footer, 2 ms against DuckDB's 28
to 32 ms (`layer-store`); and the working store is SQLite, not a `.duckdb` file (below).

### 2.2 What each store is for

| Store | For | Format | DuckDB reaches it with |
| --- | --- | --- | --- |
| **Parquet files** | every dataset and published build; the record of derived data | Parquet, zstd, immutable | a path or glob; `hive_partitioning`; `read_parquet`, `COPY ... TO ... (FORMAT parquet)` |
| **Local** (`.local/`) | caches, scratch and leased checkouts of hot datasets | Parquet; SQLite for the working store | a path |
| **Archive** (USB, NAS) | official copies, raw responses as received, cold data; never worked on in place | Parquet, raw compressed, manifests | a path once mounted; a job checks out first (`archive-upkeep`) |
| **SQLite** | working store: registries, ledgers of ids, a build being written, rate-limit and fetch logs; one portable file, WAL, many readers and one writer | `.sqlite` | `ATTACH 'x.sqlite' (TYPE sqlite)` (the sqlite extension) for joins and exports |
| **Neon Postgres** | shared metadata and app state: registries of published versions, aggregates the dashboard queries; not bulk history (ADR 0003) | Postgres tables | `ATTACH '...' (TYPE postgres, READ_ONLY)` (the postgres extension) for analysis and export; writes go through the app's own migrations |
| **R2** (Cloudflare) | shared Parquet by digest, published snapshots, the rendezvous for ephemeral workers | objects named by digest | `httpfs` with an R2 secret (`r2://bucket/...`) |
| **Hugging Face** | official home of models and label datasets (private repos, versions as tags) | Parquet and model files | `hf://datasets/<org>/<repo>@<rev>/...` (DuckDB's hf support); `hf` CLI to publish |
| **Workers** (Tailscale host, RunPod, GitHub Actions, Cloudflare) | compute, never a record | checkouts or remote reads | see 2.6 |

Extension names and URL schemes are written from DuckDB's documentation as of 1.4; the skill's
first task is to verify each against the pinned version and write the recipe that was run, not
this table.

### 2.3 Schemas and versions

- **One declared schema per dataset**, in code in the owning package (an Arrow schema), mirrored
  in the package's `docs/` as a table, and recorded in the manifest as `schema_version`. A
  reader refuses a version it does not know (football-scans' layer reader refuses all but two).
- **Meaning changes get a new dataset name; added columns are a minor version** (stock-vibes'
  contract rule, adopted as is). A change to the grain or the identity is a major version with a
  record (ADR in repos that keep them).
- **Identity is the sha256 of the file.** Paths may also carry a human version (`v14`, `r3`,
  `block=2024-W23`), but the digest is what a pin records and what a reader verifies.
- **One manifest shape** for a published dataset version, `manifest.json` beside the files:
  `dataset`, `version`, `schema_version`, `code` (the builder and its commit), `inputs` (pinned
  versions or digests it read), `files` (path, sha256, bytes, rows), `created_at`. The base is
  football-scans' layer manifest, which is the superset of the three shapes in use. A run's
  **pin** (stock-vibes' `MarketPin`: block id to digest) stays a separate, smaller thing: what a
  run read.
- **Names move, versions do not**: a name (`current`, `next`) points at one version, with a
  history row for each move (`layer-store`).

### 2.4 Timestamps

- Every instant is an Arrow `timestamp(us, "UTC")`, column names end in `_at`.
- A dataset that a replay, backtest or model can read **as of a time** has `event_at` and
  `available_at` (the earliest we could have known it), both required, refused if missing: the
  point-in-time rule, as stock-vibes' contract states it. `ingested_at` or `fetched_at` is per
  version, not per row.
- Datasets that are not as-of data (labels, build outputs) need only the instants they have
  (`labelled_at`, `built_at`) and say so in their schema table. The rule is not imposed where no
  reader would use it.

### 2.5 Append-only, content-addressed, atomic

- Published files are never modified or deleted by a writer; a fix is a new version, an old one
  retires by policy (`disk-upkeep`).
- Writes go to a temp file, are verified, then renamed (stock-vibes `files.py` does this);
  a published build is guarded in code (football-scans' `assert_writable`).
- The lifecycle is `layer-store`'s: plan, write, audit, publish, promote, serve, retire. The
  audit is what stock-vibes calls "closed" for a block.
- Raw inputs are stored as received, compressed, in the archive, and never re-derived in place.
- A copy is verified (sha or count and size) before its source is deleted: already policy in
  `toolchain` and `archive-upkeep`.

### 2.6 Moving data to and between stores, and workers

- **Publish is explicit**, never a side effect of reading (ADR 0008). Order: write local, verify,
  copy to the archive (the record), then to R2 or HF if the source's sharing class allows.
- **Sharing class decides where bytes may go** (ADR 0013: `shared`, `personal`, `excluded`):
  generalized to every dataset, written in the repo's source register.
- **Workers read products where they are**, not re-assembled bundles (`data-access.md` rule 10).
  - Tailscale host (the 5090): leased checkouts by rsync or ssh from the archive or HF
    (`local-upkeep`); jobs read local Parquet.
  - RunPod and GitHub Actions: no persistent disk or no Tailscale, so they read by URL from R2
    (or `hf://`) with a read-only secret, and write only to a scratch prefix or an artifact; a
    publisher with a write token promotes it.
  - Cloudflare Workers: no DuckDB. They are served from Neon or a small JSON or Parquet export
    read with hyparquet; no browser or Worker query engine until a query needs one (open
    question 6).
- **Workers are never a record.** Their output returns to a store through a publish.

### 2.7 Secrets

- Local values live in `.env` (gitignored), named as today (`R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL`, the HF login).
- DuckDB gets them with a session `CREATE SECRET` built from the environment at connect time.
  **Never `CREATE PERSISTENT SECRET`** (it writes the key unencrypted into the user's home),
  and never a key in a query string, a manifest, a log, a ticket or a PR.
- Readers get read-only credentials; publishers hold the write token; CI keeps them as repository
  secrets (`gh-repo` skill). Neon: a branch per person, pooled string for apps.

### 2.8 Budgets

- Every repo's `docs/storage.md` states a budget per store (numbers are the repo's, not this
  policy's): internal disk floor and `.local` budget, archive, R2 bytes and writes, Neon bytes,
  HF private storage. Examples already written: stock-vibes under 8 GB in R2, 500 k writes a
  month, 0.4 GB in Neon (ADR 0008); football-scans' HF limit note (`docs/storage.md`).
- A report command (`yarn storage:status`, ADR 0008's promise) prints use against budget;
  exceeding one is a review gate, like any spend.
- Anything billable (RunPod, Databento, paid tiers) needs the human's go-ahead, with the estimate
  first (`data-pull` step 2). This policy invents no thresholds; where a repo has none, it writes
  one and cites why.

## 3. Where it lives as skills

Recommendation: **a new `vibes-store` skill in vibes-repo**, with `references/`:

| Reference | Holds | Taken from |
| --- | --- | --- |
| `SKILL.md` | the three choices, the store table, the exceptions rule | this proposal 2.1, 2.2 |
| `reach.md` | the recipe per store, as run and verified: local, R2, HF, SQLite, Neon, in Python and TypeScript; extension install, offline workers | new |
| `datasets.md` | schema, manifest, versions, names, timestamps, append-only, lifecycle | `layer-store` (generic half), stock-vibes contract, `label-dataset` manifest |
| `moving.md` | publish order, sharing classes, workers, verify-before-delete | ADR 0008 and 0013, `archive-upkeep`, `data-pull` steps |
| `secrets-budgets.md` | secret handling for DuckDB and each store, the budget table shape, `storage:status` | ADR 0008, `gh-repo` |

Why vibes-repo and not vibes-model: stock-vibes links vibes-repo's skills but not vibes-model's,
and the policy is not about models. Why a new skill and not an extension: `local-upkeep` and
`archive-upkeep` are lifecycle ceremonies (leases, tagging, doctor); each would gain a second
subject. They keep their scope and gain one line each: "format and engine: `vibes-store`".

What moves from vibes-model (proposed, each by its owner's word):

- `layer-store`: the generic sections (words, versions and names, lifecycle, engines, backups,
  budget, anti-patterns) move to `vibes-store/references/datasets.md`; the **layer package format**
  and corpus specifics (`package-format.md`, `adoption.md`, `research.md`) stay in vibes-model as
  the corpus repos' worked example. The skill that stays points up.
- `label-dataset/references/storage.md`: the ledger event, JSONL versus Parquet reasoning and
  the label manifest fields stay (label policy is its domain); snapshots and the manifest's file
  list defer to `vibes-store`.
- `archive-upkeep` "Publish" (HF): stays, since publishing is an archive ceremony; reading by
  `hf://` goes in `reach.md`.
- `model-package/references/data-access.md`: stays; gains a line that the batch reader is a
  DuckDB or pyarrow scan.
- `data-pull` stays in stock-vibes (it is vendor-specific); its steps 5 and 6 cite `vibes-store`.

A shared helper package (open question 4) would live in vibes-package, not here.

## 4. Migration sketch, smallest first

1. **vibes-repo**: write the skill (docs only) from this proposal after the owner's review;
   verify each `reach.md` recipe against DuckDB 1.4.2 (the version football-scans and tecmo
   already pin) with the dev R2 bucket and a dev Neon branch, as shared dev data allows.
2. **football-scans** (nearest): no format change. Align the manifest to the one shape; point its
   `store-policy.md` and `layer-packages.md` at the skill; keep the working store plan
   (`layer-store` phases). Use `reach.md` for the GPU box's reads of packages.
3. **stock-vibes**: an ADR superseding ADR 0003's DuckDB sentence ("the engine, not a maybe");
   add `duckdb` to `market-store` and one reader (`scan(dataset, vendor, underlying, range)`
   over the local tier, and over R2 when keys are present), tests against the existing blocks;
   build `storage:status`; leave writes, digests, pins and the replay as they are. A
   `manifest.json` per dataset is optional there, since the contract is its manifest: write the
   schema table once as code and generate the contract's table from it only if drift appears.
4. **vibes-model users**: the label builder writes splits through DuckDB `COPY` with the
   manifest of the one shape; HF label datasets are read by `hf://` on workers that lack a
   checkout; `rig-core` reads datasets through one reader. Label ledgers stay JSONL.
5. **tecmo-super-bowl** (last, by touch): no sweep, since its pipeline is moving to
   football-scans. New datasets follow the policy; when a SQLite cache in `docs/storage.md` is
   next touched, classify it (working store: stays SQLite; dataset: becomes Parquet with a
   manifest; cache: stays with a rebuild line); pickled tables become Parquet. The
   `local-paths` guards stay until each dataset has one reader.

## 5. Open questions for heygrady

1. **"One engine" and the two exceptions.** Does "DuckDB is the one engine" allow SQLite as the
   working store and pyarrow for measured point reads? Recommendation: yes, with each exception
   written beside its measurement; everything else (scans, joins, aggregates, every Parquet
   write, every remote read) goes through DuckDB. A `.duckdb` file as a working store is out:
   it takes one writing process, while SQLite's WAL lets several agents read during a write.
2. **Where it lives.** A new `vibes-store` skill in vibes-repo, with `layer-store`'s generic half
   moving over? Recommendation: yes; the layer package format stays in vibes-model.
3. **`.duckdb` files at all?** tecmo's `inputs.duckdb` is a hand-off to workers. Recommendation:
   allowed as scratch or transport, opened read-only by workers, never a record and never
   published; Parquet is the hand-off by default.
4. **A helper package** (`open_store()` returning a connection with extensions loaded and secrets
   set from the environment, Python and TypeScript)? Recommendation: not yet; write `reach.md`
   first and extract it when two repos hand-write the same connect code. It would live in
   vibes-package.
5. **HF: checkout or `hf://`?** Recommendation: checkout (with a lease) for training and long
   jobs, `hf://` for ad-hoc reads and workers without disk; datasets stay private; storage counts
   against the account's free private limit that football-scans' `docs/storage.md` records.
6. **Reading from Cloudflare Workers and the browser.** DuckDB-wasm, hyparquet, or exports?
   Recommendation: hyparquet or small exports until a dashboard query needs more; no wasm until
   then. stock-vibes' dashboard is the first customer.
7. **One manifest shape.** Is football-scans' layer manifest the base, with the run pin separate?
   Recommendation: yes; the three shapes in vibes-model collapse into it.
8. **`available_at` everywhere?** Recommendation: only for as-of datasets (2.4); labels and
   build outputs keep their own instants.
9. **DuckLake.** `layer-store` says not yet, with revisit triggers (hand-written time travel,
   row edits, multi-table commits). Recommendation: keep it; revisit by those triggers only.
10. **Neon through DuckDB.** Read-only `ATTACH` for exports and analysis; writes only through app
    code. Recommendation: yes. Needs no new spend (the branch scales to zero).
11. **Pin and age gate.** DuckDB (and its extensions, which download on first use) pinned
    exactly in each repo, through the dependency age gate (stock-vibes ADR 0012). Recommendation:
    pin as football-scans does (`duckdb==1.4.2`); the one version everywhere until a repo has a
    reason, and extensions pre-installed on workers without network.

## 6. What I did not check

DuckDB's extension behavior was not run; the recipes in 2.2 are from its documentation as I know
it and are what the skill's first task verifies. Row and file counts for football-scans and
tecmo are greps of source files, not of data (the archive drive is slow, so no data folder was
walked). stock-vibes' dashboard reading path was not read.
