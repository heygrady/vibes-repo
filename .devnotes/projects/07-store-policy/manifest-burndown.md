# Plan: one manifest shape, football-scans first (pilot, process, burndown)

Status: decisions taken 2026-12-04 (below); the store-package interface is next, for review. Ticket:
[261203-standards-store-policy](../../tickets/closed/261203-standards-store-policy.md). The shape:
`skills/vibes-store/references/datasets.md`, "The manifest". The inventory behind this plan:
[manifest-inventory.md](manifest-inventory.md).

heygrady, 2026-12-04: "Let's make sure this is well documented and planned. Doing one or two as a
pilot and then writing up the process for the others and starting a burndown with terra or sonnet
agents."

## What we found

football-scans has about **120 places that write a `manifest.json`**, every one a hand-written
`json.dumps`, in eight families (counts per package: continuation-model ~42, region-model ~33,
document-splitter-model 12, block-type-model 9, documents 8, ad-mask-model 7, best-blocks 4,
page-skip 3, block-store 2, tools 2, embeddings 1, rapid-coverage 1).

1. **Layer packages**: block-store (`layer_package/publish.py:210`, the only writer with a
   `schema_version`, the only reader that refuses an unknown one), its `reframe.py` and block
   maps, and rapid-coverage's own small `LayerManifest`.
2. **Annotation layers** (`parts{stem: sha}`, model, service, version, build): best-blocks,
   region, continuation, block-type, ad-mask, page-skip, splitter.
3. **Label datasets**: three through vibes-model's `rig_core.dataset.build` (closest to the target
   already); the rest hand-written in region-model (with in-place ledger appends), block-type,
   ad-mask, continuation.
4. **Releases**: `rig_core.release.zstd_copy`'s `release-manifest.json`, plus each package's
   `release.py`.
5. **Model weights**: best-blocks, splitter, page-skip trainers (`rig_core.weights.files`).
6. **Embedding products** (own `format`, a `MANIFEST.sha256` sidecar).
7. **Documents release and stages**, behind a `current.json` pointer.
8. **Run receipts**: not dataset manifests. Out of scope.

The same key means different things across writers: `version` is a build id in layers, a model
version in annotation layers, `modelVersion` in the splitter; `files` is a list in some and a
`{name: sha}` map in others.

## Rules for every change

1. **New versions only. Published manifests are never rewritten.** Many things hash a manifest's
   bytes: block-store's catalog (`reader.py:270` refuses a manifest whose sha differs), embeddings'
   `LEAD_PRODUCTS` and index file names, the documents `current.json`, and a dozen run pins. A
   rewrite breaks all of them. No backfill is planned; if one is ever wanted it is its own ticket
   with a backup, new shas and every pin updated together (`embeddings/product.py:150`
   `backfill_libraries` is the only precedent).
2. **Readers accept both shapes** until no old version is read: the old one by its keys, the new
   one by `schema_version`. block-store already does this (`spec.READABLE_VERSIONS`).
3. **Map per family, once.** Each family's row in the mapping table below is decided before its
   packages move, so agents do not reinterpret `version` package by package.
4. **The target is a floor, not a cage.** A writer keeps its own extra keys (`kind`, `service`,
   `tables`, `policy_version`, `preprocessing`); it adds or renames to reach the shared ones.
   `files` becomes a list of `{path, sha256, bytes, rows}`.
5. **Manifests rewritten while a build runs** (splitter `annotator.py:132`, region ledger appends)
   switch shape only at publish; the in-place path is left alone.
6. **Archive and published folders are never touched.** Tests use fixtures; a pilot proves the new
   shape on a fresh local version.

## The shared keys, per family

| Family | `dataset` | `version` | `code` | `inputs` | `created_at` |
| --- | --- | --- | --- | --- | --- |
| Layer packages | the layer | the build id | `builder` as `{package, path, commit, dirty}` | pinned builds as `{dataset, version, sha256}` (manifest sha) | `published_at` renamed |
| Annotation layers | `<model>-layer` (decide in the pilot) | the build the layer covers plus the model version: `<model version>@<build>` | the annotator package and commit | the model release and the base build, with shas | when written |
| Label datasets | the dataset | its version | `builder` as code | ledgers and input datasets, with shas | `built_at` / `builtAt` |
| Releases, weights, embeddings, documents | decided when the family moves | | | | |

## A shared writer

Hand-written JSON in 120 places is why the shapes drifted. One small module writes and reads the
shape: `write_manifest(folder, dataset=, version=, schema_version=, code=, inputs=, files=,
extra=)` (computes sha256, bytes and rows for the files; writes temp then renames) and
`read_manifest(path)` (returns the shared keys from either shape, for readers in transition).
Recommended home: **`rig_core`** in vibes-model, which football-scans already pins
(`rig-core@0.15.0`) and whose `dataset.build`, `release.zstd_copy` and `weights.files` already
write three of the families. This is not the `open_store()` helper the policy deferred (open
question 4): that one was connection code; this one is the shape itself, already written by hand
in two repos.

## Pilot (two)

1. **rapid-coverage** (football-scans): one writer (`publish.py:169`, `types.py:68-108`), one reader
   (`reader.py:33`, `verify_layer`), one published version (`v1`). Move `LayerManifest` to the
   shared writer for new versions; the reader accepts `v1` as it is. Proves the in-repo path:
   writer, reader in transition, `MANIFEST.sha256` still listing `manifest.json`.
2. **`rig_core.dataset.build`** (vibes-model): add the shared module there, switch label datasets
   to it (`schema_version`, `code.commit`, `created_at`, `bytes`), release `rig-core`, bump the pin
   in football-scans. Covers three football-scans writers at once (best-blocks, page-skip x2) and
   proves the cross-repo path: publish, pin bump, consumers unchanged.

Each pilot ends with what it learned written into the process below before the burndown starts.

## The process (one package per agent)

The unit is one package's writers of one family. A delegate gets this brief:

1. Read the package's manifest writers and every reader of them (the inventory's lines are the
   start, not the end: grep for `manifest.json`, the family's keys, and sha pins of the manifest).
2. Apply the family's mapping row. Anything it does not settle is a yellow, not a guess.
3. Switch each writer, for new versions only, to `rig_core`'s `write_manifest`, its own keys
   passed as `extra`.
4. Make each reader accept both shapes (`read_manifest`, or the old keys when `schema_version` is
   absent).
5. Tests: the writer emits the shared keys (a fixture folder); each reader reads an old-shape
   fixture and a new one. No archive reads.
6. `yarn fmt`, `yarn check`, the package's tests.
7. Report red, yellow, green (`delegate` skill) with file:line for every writer and reader
   changed and every one left.

From pilot 1: rename own keys that read as shared ones (`schema` to `columns`); keep the old shape
in one function or branch per reader so the migration deletes it in one place; tests assert
`differs`, not the exact message; split a module before a dual path pushes it past 300 lines;
read one real old version (read-only) as the probe.

Tiers: **terra** for families with one decided mapping and plain writers (annotation layers,
weights); **sonnet** where a package has in-place appends, many readers or pins (region-model,
continuation-model, documents). The overseer reads every red, a sample of yellow, and probes one
changed reader per package against a real old manifest (read-only).

## Burndown (after the pilot)

| Order | Unit | Writers | Tier | Note |
| --- | --- | --- | --- | --- |
| 1 | block-store layer packages | 3 | sonnet | schema `-4`; catalog stores the new sha; readers keep 2 and 3 |
| 2 | annotation layers: best-blocks, page-skip, ad-mask, block-type | ~20 | terra | one family row |
| 3 | weights (`rig_core.weights` users) | ~6 | terra | |
| 4 | region-model | ~33 | sonnet | appends stay in place; datasets with `inputs.manifestSha256` |
| 5 | continuation-model | ~42 | sonnet | releases, layers, `publication.immutable` |
| 6 | document-splitter-model | 12 | sonnet | `modelVersion`; per-source rewrites |
| 7 | releases (`zstd_copy`), embeddings, documents | ~10 | sonnet | each family's row decided first |

Each row is a ticket in football-scans, filed when the pilot is written up. Other repos (vibes-model
users, stock-vibes, tecmo) follow by touch, through `rig_core`.

## Pilot 1: rapid-coverage (2026-12-04, done, not yet landed)

football-scans `packages/rapid-coverage`, pinned to `store@0.1.0` (vibes-repo `packages/store`).

- **What changed.** `publish_layer` writes the vibes-store manifest for v2 on: `dataset`
  (was `layer`), `schema_version: rapid-coverage-2` (new), `code` from git (new), `files` with
  sha256, bytes and rows (were in a `MANIFEST.sha256` sidecar), `sort`, `created_at`; its own keys
  as extras (`engine`, `columns`, counts, `sources`). Publishing into a published folder raises
  `Published`. `verify_layer` moved to its own module (`verify.py`); it checks a v2 layer by the
  manifest's file list and refuses an unknown schema version, and keeps the v1 path, isolated in
  `_verify_v1_files`, until v1 is migrated. `LayerManifest.from_dict` reads both shapes, so the
  reader and the CLI did not change.
- **Proof.** 23 tests pass, three new (never rewritten, unknown schema refused, a v1-shaped
  fixture still verifies and reads). The real v1 on the archive verifies read-only: 248 files,
  no problems.

What it taught the process (folded into "The process" below):

1. **Rename keys that would read as shared ones.** v1's `schema` (column types) became `columns`,
   so nobody confuses it with `schema_version`.
2. **Isolate the old shape in one function** (`_verify_v1_files`, one branch in `from_dict`): the
   migration deletes it in one place.
3. **Tests that matched messages need loosening.** The library checks size before sha, so a
   tampered file now reports `size differs`; tests assert `differs`.
4. **Dual paths grow files.** `publish.py` passed 300 lines; verify became its own module. Plan
   the split rather than meet the warning.
5. **Every writer needs `code` from git.** rapid-coverage has a small `_code()`; block-store's
   `builder` does the same. Two writers: it moves into the library (`Code.from_git`) with
   library v1.
6. **Without a catalog, nothing pins `manifest.json` itself** (v1's sidecar covered it). Fine for
   rapid-coverage (no catalog, one reader); a store with a catalog records the manifest's sha
   (block-store does). The store package proposal makes the catalog part of every store.
7. **The pin** is a git source in the package's own `[tool.uv.sources]`, tag `store@<version>`.

## Decisions (heygrady, 2026-12-04)

1. **A `vibes-store` Python package**, not `rig_core`: "Ok. Let's do that." It holds the manifest
   writer and reader first; `rig_core` depends on it. It lives in vibes-repo beside the skill.
2. **rapid-coverage is the first pilot.** "We need to plan out changes to block-store. Block-store
   is a good example. Stock-vibes has a market-store. These repos both have a central store
   concept. So, that's kind of what we're trying to formalize here." The second step is the
   **store package**: what every repo's central store (block-store, market-store, a future
   `foo-store`) provides, designed from those two, then block-store's changes planned against it.
3. **Old shapes are migrated, not left behind** (replaces "no backfill"): "once we have a future
   looking interface we approve of we should migrate off of the older rigs and not leave behind a
   rats-nest of different ways of doing the same thing with all of these edge-cases left
   lurking. The goal is if you're in a vibes repo you know how data storage should work and if
   there's a missing package ... then it's clear what needs created and how it should work."
   So rule 1 above holds only during the transition. The burndown ends with a backfill per
   family (a backup, new manifests, every pin of the old bytes updated in the same change, the
   old-shape readers deleted), and the store package is what makes that one operation per repo.
