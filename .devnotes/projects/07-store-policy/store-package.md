# Proposal: the store package, one per repo, on the `vibes-store` library

Status: decided 2026-12-04 (section 7); library v1 in progress. Ticket:
[261203-standards-store-policy](../../tickets/closed/261203-standards-store-policy.md). Evidence:
a read-only comparison of football-scans' block-store and stock-vibes' market-store (2026-12-04,
summarized in section 2). The manifest plan this extends: [manifest-burndown.md](manifest-burndown.md).

heygrady, 2026-12-04: "Block-store is a good example. Stock-vibes has a market-store. These repos
both have a central store concept. So, that's kind of what we're trying to formalize here ... The
goal is if you're in a vibes repo you know how data storage should work and if there's a missing
package (some new repo doesn't have a foo-store, or whatever is expected) then it's clear what
needs created and how it should work so we're not faced with policy gaps every time."

## 1. The idea

Every vibes repo that keeps data has **one store package** (`<domain>-store`: block-store,
market-store). It owns the repo's datasets: their keys, schemas, writing, publishing, catalog,
reading, verifying, copying and retiring. Nothing else in the repo opens a data file or a catalog
by path.

What is the same in every store comes from the **`vibes-store` library** (vibes-repo
`packages/store`); what is the repo's own stays in the store package. A new repo gets its store
from a **pkg-doctor template** (`pkg-doctor new py-store ...`), and a **conformance suite** in the
library runs against every store's tests, so "on policy" is checked, not remembered.

## 2. What the two stores have today

| Part | block-store (football-scans) | market-store (stock-vibes) |
| --- | --- | --- |
| Identity | build id, `layers/<layer>/<build>` | `BlockKey`, Hive path, digest of the file |
| Schema | `schema_version`, refuses unknown; schema is SQLite DDL | per vendor package; only the as-of columns enforced; no `schema_version` |
| Write | `.partial`, verify, rename; `assert_writable` | temp, rename, refuse existing; no verify |
| Manifest | `manifest.json` per package | none; the registry row (digest, rows) stands in |
| Catalog | `layer_packages` in the working SQLite file; registries exported at publish | Neon `market.block_versions` (a Protocol with Neon and memory backends) |
| Names and pins | `feed_names` with history; pin is the build id | no names (latest is implicit); `MarketPin` block to digest |
| Verify | `verify`, `package-parity`, `readers-audit` | digest checked on pull only |
| Copy, checkout | `push`, `checkout` via `.partial`; asset.json with lease | R2 `pull`; no lease or asset.json |
| Retire | `retire` with readers-audit gate, chunked deletes | none |
| Status, budgets | budgets in `docs/storage.md`, `pkg-doctor storage` | budgets in ADR 0008; `storage:status` not built |
| Secrets | none needed | env vars; pyarrow S3, not a DuckDB session secret |
| CLI | `block-store`, ~40 commands (argparse) | `python -m ... status|publish` (argparse, off the cli-feature skill) |

Each is strong where the other is weak: block-store's lifecycle (verify, copy, retire, names) and
market-store's shared tier (a real registry, R2, pins by digest).

## 3. The interface

### The library (`vibes_store`) implements

| Part | API (sketch) | Taken from |
| --- | --- | --- |
| Manifest | `Manifest`, `write`, `read`, `verify` (done: `manifest.py`) | block-store |
| Writing a version | `write_version(root, dataset, version, fill: Callable[[Path], None], ...) -> Manifest`: `.partial`, describe, verify, rename; refuses an existing version | both |
| Catalog | `Catalog` Protocol: `register(entry)` (idempotent, last), `get(dataset, version)`, `versions(dataset)`, `manifest(dataset, version)`; SQLite and Postgres backends | market-store's Protocol, block-store's columns |
| Names | `Names`: `resolve(name)`, `point(name, version, reason)`, `history(name)` | block-store `feed_names` |
| Pins | `Pin`: dataset+version to manifest sha; refuses two for one; `for_replay` | market-store `MarketPin` |
| Copy | `copy_version(src, dst, ...)`: `.partial`, verify, rename, `asset.json` (designation, lease) | block-store `push`/`checkout` |
| Retire | `retire(version, gate=..., delete=...)`: the repo supplies the readers audit and the delete | block-store |
| DuckDB | `duckdb_session(env)`: session secrets for R2, HF, Neon read-only (the `reach.md` recipes) | new |
| Status | `status(budgets) -> lines`: use against `docs/storage.md` budgets, `--json` | new (both lack it in code) |
| Errors | `Published`, `Damaged`, `PinMissing`, `SchemaUnknown`, `ManifestError` | both |
| Conformance | `vibes_store.testing`: tests a store's `Store` must pass (publish then read, damage is loud, never rewritten, unknown schema refused, pin replays, copy verified, missing checkout raises) | new |

### Each store package provides

- **Datasets**: an Arrow schema and `SCHEMA_VERSION` per dataset, its sharing class, its keys.
- **`open_store() -> Store`**, composing the library: `read`, `publish`, `checkout`, `verify`,
  `status`, `retire`, and `assert_writable`. The read filters and domain readers are the repo's.
- **A CLI** `<domain>-store status|publish|checkout|verify|retire [--json]` on the cli-feature
  skill (cyclopts, exit codes), plus the repo's domain commands.
- **Docs**: overview, schema table, publish and catalog, retire, and the `docs/storage.md` rows.
- What stays the repo's: block-store's OCR layers, views, feeds and compaction; market-store's
  ISO-week blocks, NYSE calendar, vendor policy, rate limits, freshness and as-of columns.

## 4. Three choices inside it (recommendations)

1. **Where the manifest lives.** One shape, two homes: a `manifest.json` beside a multi-file
   version (block-store packages), or the catalog row for a one-file version (market-store's
   weekly blocks, thousands of them). `Catalog.manifest(...)` returns the same `Manifest` either
   way. Recommendation: yes; the shape is the policy, the file is not.
2. **Names in the library.** Recommendation: yes, small; market-store adopts them when a reader
   needs `current` rather than "latest", not before.
3. **block-store's catalog stays in its working SQLite file**, behind the `Catalog` Protocol,
   exported at every publish as today. Recommendation: keep; moving it is churn without a gain.

## 5. Order of work

1. **rapid-coverage pilot** (approved): its writer uses `vibes_store.manifest` for new versions;
   its reader accepts `v1` until the migration. Pins `vibes-store` from vibes-repo.
2. **Library v1** after this proposal is approved: `write_version`, `Catalog` (SQLite, Postgres),
   `Names`, `Pin`, `copy_version`, errors, the conformance suite.
3. **Plan block-store** against it: what moves into the library (manifest, catalog, names,
   copy), what it keeps; a burndown of its importers' direct reaches into `spec`, `package`,
   `catalog` (about 170 to 250 importer files each).
4. **Plan market-store** against it: a `schema_version` per dataset, the manifest as its catalog
   row, verify and status commands, DuckDB secrets for R2, the CLI on cyclopts.
5. **Template**: `pkg-doctor new py-store` from what the two adoptions settle; the skill gains
   "The store package" section saying a repo with data has one.
6. **The manifest burndown** (football-scans' ~120 writers) runs on the library, then each
   family's **migration**: old manifests rewritten with their pins in the same change, old-shape
   readers deleted. No family is done while an old shape is still read.

## 6. Decisions for heygrady

1. The store package as the formal concept: one per repo, on the library, from a template, checked
   by a conformance suite?
2. The library's scope in section 3, built in that order (v1 first, DuckDB and status after)?
3. The three choices in section 4?

## 7. Decisions (heygrady, 2026-12-04)

1. **The store package is the formal concept**: "This is pretty standard practice? ... centralizing
   store policy per repo and keeping a suite a ready-made policy recipes in our vibes-* ecosystem
   makes this easier to scale." A repo may need more than one; each is a store package in full.
2. **Library v1's scope and order**: yes.
3. **Where manifests live**, with a principle for the whole policy: "Rules that create overkill,
   useless noise or are simply not scalable or recommended are bad policy. We want this to follow
   common good practices and to make sense and be flexible." One manifest per version: a file for
   a multi-file version, the catalog row for a one-file version. Written into the skill.
4. **Names in the library**: yes; adopted when a reader needs them.
5. **block-store's catalog stays in its SQLite file**: on policy, now written down. A registry
   is what a working store is for; it commits with the data it describes and is exported at
   every publish. Postgres when the catalog is shared across people or machines.
6. **football-scans lands last**, coordinated with heygrady so the 5090 agents are ready for the
   release ceremony.
