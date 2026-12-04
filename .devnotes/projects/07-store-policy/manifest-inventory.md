# Inventory: manifest writers and readers in football-scans (2026-12-04)

A read-only survey of football-scans `packages/`, `tools/`, `apps/` (a sonnet Explore agent,
grep plus reading the key writers and a sample of the rest; the region, continuation and
documents long tails are summarized by family). Paths are relative to `packages/` unless they
start with `tools/` or `rig_core/` (vibes-model, pinned `rig-core@0.15.0`). For the plan:
[manifest-burndown.md](manifest-burndown.md).

## Writers

| Writer | Artifact | Keys | Against the target |
| --- | --- | --- | --- |
| block-store `layer_package/publish.py:210` | layer package | build, layer, kind, schema_version (`block-store-layer-package-3`), code_ver, inputs (empty), sort `{table: cols}`, compression, row_group_rows, columns, tables, derived, files `[{path, table, first_source, last_source, sha256, bytes, rows}]`, published_at, builder `{path, commit, dirty}` | `build`/`layer` for version/dataset; `builder` for code (no package); `published_at`; `sort` a dict; `inputs` empty |
| block-store `reframe.py:111` | derived layer package | as above, `inputs: [build]`, `reframe` | inputs are bare ids |
| block-store `cli_block_map.py:169` | block map | contract, map, old, new, created, rows, inputs, promise, format, files `[{path, sha256, bytes}]` | no version, code, rows per file |
| rapid-coverage `publish.py:169` (`types.py:81`) | engine-read layer | layer, version, engine, schema, source_count, total_pages, total_lines, created_at, sources | no dataset, schema_version, code, inputs, files (shas in `MANIFEST.sha256`, `publish.py:85`) |
| embeddings `product.py:114` | embedding product | format, product, recipeId, recipe, libraries, rows, views, segments | no files, version, code, created_at; shas in `MANIFEST.sha256` |
| embeddings `product.py:149` `backfill_libraries` | rewrite of a published manifest | adds libraries | the only rewrite precedent (backup, new sha, sidecar) |
| best-blocks `annotate.py:157`, `trial.py:133` | annotation layer | model, version, release, service, features, dataset, parts `{stem: sha}`, pairs | parts a map; no code, created_at |
| best-blocks `trainer.py:243`, `pair.py:224` | weights | meta with `dataset.version`; files `{rel: sha}`, preprocessing | read on the GPU host (`pair_gpu/score.py:32`) |
| `rig_core/dataset.py:152` (best-blocks `dataset.py:81`, page-skip x2) | label dataset | dataset, version, policy_version, builder `{name, version}`, ledgers `[{path, rows, sha256}]`, files `[{path, sha256, rows}]`, not_carried, splits, card | closest; no schema_version, commit, created_at, bytes |
| region-model `block/annotate.py:454`, `block/oof_serve.py:157` | annotation and OOF layers | model, service, version, feed, build, parts, ~20 more | `build` is the corpus build |
| region-model `dataset/build.py:451`, `dataset/ledgers.py:292` | label dataset, ledger | dataset, policy, builtAt, files, counts; ledger, migratedAt, files `{name: sha}` | camelCase; no version, code |
| region-model `strokes.py:125`, `flow_reread.py:168`, `appends.py:151`, `flow_answers.py:430`, `lanes/same_page.py:82` | in-place ledger appends | `appends[]`, files shas replaced via `manifest.json.part` | mutate by design |
| region-model `rekey_r5.py:260`, `reread_candidate.py:311`, `splitter_read_build.py:80`, `sweep_*_build.py`, `card_text_read.py:265`, `deck_kicker_build.py:234`, `schedule_dataset.py:289`, `entry_split_normalize.py:321` | derived label datasets | dataset, policy, inputs `{path, manifestSha256}`, files `{rel: sha}` | inputs a dict |
| region-model `release.py:86`, `dataset/release.py:237` | model release | dataset manifest plus version, policy_version, files | writes a copy under `out/`; HF `manifests/<version>.json` |
| continuation-model `release*.py`, `layer/finish.py:203`, `layer_v15/finish.py:108`, `layer/publication.py:97`, `origin/filter_saved.py:73`, `inputs_v12/v13 build.py`, `promotion/__init__.py:96` | releases, layers, inputs builds, gate scores | varied | `publication.py` records `sourceManifestSha256`, `immutable: true` |
| splitter `features/annotator.py:64` | annotation layer | format, model, service, contract, modelVersion, release, scope, shas, parts, coverage | rewritten per source while built (`:132`) |
| splitter `artifacts.py:64`, `sequence/*`, `snapshots.py:150`, others | weights, label snapshots, shards | format or policy, files or parts as maps | `artifacts.py:37` refuses overwrite |
| block-type `features/layer.py:77,132`, `dataset.py:361`, `derive.py:160`, `release.py:46` | layers, datasets | model, service, version, feed, build, parts, at; name, build, at, rows, counts | |
| ad-mask `annotator.py:173`, `dataset.py:284`, `release.py:93`, `region_reads.py:275`, `rekey.py:136`, `page_skip_ads.py:119`, `owner_review.py:103` | layers, dataset, release | model, version, release, service, policy, reads; mask | |
| page-skip `annotate.py:86`, `paddle_balanced/trainer.py:155`, `score.py:110` | layer, weights, scores | model, version, release, service, parts | |
| documents `release.py:139`, `stage_build.py:194`, `stage_merge.py:121`, `contexts/stage.py:369`, others | release and stages | contract, created, commit, versions, sources, counts, files | `current.json` pointer |
| `rig_core/release.py:22` `zstd_copy` | `release-manifest.json` | format, files | used by region, ad-mask, block-type, continuation, documents |
| tools/rented-gpu `assets.py:111` | `MANIFEST.sha256` text | sha, size, path | not a dataset manifest; out of scope |

## Readers

- block-store: `layer_package/package.py:30` refuses an unknown `schema_version`
  (`spec.py:20` `READABLE_VERSIONS`); reads build, files, tables, sort (`package.py:47`,
  `reader.py:128`); `retire.py:90`, `reframe.py:80`, `push.py`.
- rapid-coverage: `reader.py:33`, `publish.py:192` `verify_layer` require version, engine,
  schema, counts, created_at, sources; `block-store/balanced.py:50` reads through it.
- annotation layers: `rig_core/layers.py:67` (`service`), `flow_graph/oof_reader.py:50`,
  `documents_reader/current.py:57`, splitter `features/inputs.py:134`, best-blocks
  `trainer.py:58`, `hard.py:74`, `rebase.py:145`, `pair_gpu/score.py:32`.
- embeddings: `reader.py:153`, `lead_pack.py:115`, `adapters.py:88`, `catalog.py:17`.

## Pins of a manifest's bytes (a rewrite breaks these)

- block-store catalog `manifest_sha256` (`catalog.py:21`), checked on open (`reader.py:270`),
  `retire.py:91`, `push.py:21`.
- embeddings `lead_pack.py:44` `LEAD_PRODUCTS`; `index.py:38` index named by manifest sha.
- `documents_reader/current.py:76` (`current.json` `manifestSha256`).
- `documents/assembly/layers.py:260`, `assembly/splitter_heads.py:156`,
  `scoreboard/perfect/pin.py:98`, `perfect/run.py:342`, `ad_mask_model/features/supplement.py:68`,
  `continuation_model/features/rerank_net/oof_layer.py:61`, splitter `cutover_board.py:135`,
  `registration.py:49`, `flow_graph/oof_reader.py:91`.
- `MANIFEST.sha256` sidecars that list `manifest.json`: rapid-coverage `publish.py:122`,
  embeddings `product.py:136`, block-store snapshot.

## On disk (from docs; the archive drive was not walked)

Layer packages `.archive/layers/<layer>/<build>/` (10 builds, 2.6 GiB on 2026-11-11,
`docs/storage.md:51`); rapid-coverage `v1`; embeddings `.archive/embeddings`; models
`.archive/models/<model>/<version>`; label datasets `.archive/labels/<model>/datasets/<version>`;
documents release `.archive/documents-release` with `current.json`.
