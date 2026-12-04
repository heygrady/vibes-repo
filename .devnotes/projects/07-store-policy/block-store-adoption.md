# Plan: block-store adopts the vibes-store library

Status: plan (2026-12-04). Runs in football-scans, released last and coordinated with heygrady
(the 5090 agents' release ceremony). Library: vibes-repo `packages/store`, `store@0.2.0`. The
concept and decisions: [store-package.md](store-package.md). The repo-wide manifest burndown it
anchors: [manifest-burndown.md](manifest-burndown.md). Evidence: the block-store / market-store
comparison (2026-12-04) and football-scans `packages/block-store`.

block-store is the reference store: it already has most of the lifecycle (write through
`.partial`, a catalog, names with history, verified copies, a gated retire). Adopting the library
mostly means its own versions of those become the shared ones, so the next store gets them free.

## The mapping

| block-store today | On the library |
| --- | --- |
| `manifest.json` shape 3 (`build`, `layer`, `builder`, `published_at`, `code_ver`, `sort` per table, files with `table`, `first_source`, `last_source`) | shape `block-store-layer-package-4` in the vibes-store manifest: `dataset` = the layer family, `version` = the build id, `code` = `Code.from_git("block-store", ...)` (with `code_ver` as an extra), `created_at`, `inputs` as `{dataset, version, sha256}`; `kind`, `compression`, `row_group_rows`, `columns`, `tables`, `derived`, per-table sorts as extras; shared `sort` = the read key `source, scan, ord` |
| per-file `table`, `first_source`, `last_source` | per-file extras: **a library change** (`FileEntry.extra`, store@0.3): partition ranges are common, and a parallel `parts` map would be the noise the policy forbids |
| `publish.py` `.partial`, verify, rename | `write_version`, with block-store's export as `fill` |
| `layer_packages` table (build, layer, kind, path, manifest_sha256, schema_version, state, published_at) | `SQLiteCatalog` in the same SQLite file and transaction (on policy: the catalog lives where its readers are); `kind` from the manifest; `path` is `location` |
| `feed_names` + `feed_name_history` | `SQLiteNames` (dataset = layer family; the newest move is the name) |
| `push`, `checkout` | `copy_version` with the checkout's `asset.json` |
| `package.verify`, the catalog sha check on open | `check_version(folder, expected_sha)` |
| `PublishedBuild`, `PackageError` | subclasses of `Published`, `Damaged` (importers keep catching the old names until the burndown) |
| `retire` with `readers-audit`, chunked deletes | stays block-store's (domain); ends with `catalog.retire` |
| `package-parity`, `stats`, the domain commands | stay block-store's |

## Phases

1. **Library 0.3** (vibes-repo): `FileEntry.extra`. Small; lands before anything in
   football-scans.
2. **New builds write shape 4** through `write_version`; readers accept 2, 3 and 4
   (`READABLE_VERSIONS`), the old shapes isolated in one reader branch (pilot 1's lesson).
3. **Catalog and names on the library tables**: create them, copy the `layer_packages` and
   `feed_names` rows over (history included), switch reads and writes, then drop the old tables.
   One migration, tested on a copy of the store first.
4. **Migrate the published packages** (about ten on the archive, 2.6 GiB, plus layout-2 ones):
   rewrite each manifest to shape 4 (the parts do not change), record the new sha in the catalog,
   update every pin of an old manifest sha in the same change (`reframe` inputs, run manifests that
   name builds), verify each package, then delete the shape 2 and 3 reader branches. The archive
   copy is the record: back up each old manifest beside it (`manifest.v3.json`) until the next
   release, then remove the backups.
5. **Importer burndown**: about 170 to 250 files reach into `spec`, `package`, `catalog` and
   `db.assert_writable` directly. They move to block-store's public surface (`open_build`,
   `resolve`, the errors), one package per agent (terra; sonnet where a package has pins), on the
   process in [manifest-burndown.md](manifest-burndown.md).
6. **Conformance**: block-store's tests call `vibes_store.testing.catalog` and `.versions`.
7. **CLI**: the store commands (`status`, `publish`, `checkout`, `verify`, `retire`) on cyclopts
   with `--json`; the ~30 domain commands follow by touch. Last, since it changes no data.

## Risks

- **The 5090 agents read packages** by build id through `open_package(build, root)`: a manifest
  rewrite changes nothing they read but the manifest sha. Phase 4 runs between their jobs, and the
  release is coordinated (heygrady).
- **Rewriting a published manifest** breaks anything that pinned its bytes. The inventory lists
  the pins; phase 4's change updates them together, and the check is that every catalog sha and
  pin resolves afterward (`Pin.check`).
- **Two writers during phase 2**: shape 3 must stop being written the day shape 4 starts, or the
  migration chases a moving target.

## Done when

- [ ] Library 0.3 with `FileEntry.extra`.
- [ ] New builds are shape 4 through `write_version`.
- [ ] Catalog and names are the library's tables; `layer_packages` and `feed_names` dropped.
- [ ] Every published package is shape 4, every pin updated, shapes 2 and 3 unreadable by design.
- [ ] No importer reaches into `spec`, `package` or `catalog`.
- [ ] Conformance suite passes in block-store's tests.
- [ ] Store commands on cyclopts.
