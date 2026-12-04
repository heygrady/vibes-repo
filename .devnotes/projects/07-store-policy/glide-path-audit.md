# Glide-path audit: football-scans and tecmo-super-bowl against the vibes-store policy

Read-only audit, 2026-12-04. Policy read: `skills/vibes-store/SKILL.md` and references, stock-vibes
ADR 0021. Not repeated here: [manifest-inventory.md](manifest-inventory.md) (every manifest writer
and pin), [block-store-adoption.md](block-store-adoption.md) (block-store onto the library),
[store-package.md](store-package.md). Sizes are `du -sh` or `stat` sums over names only; no data
file was opened. Both archive drives were attached (`/Volumes/Archive`). Hard links make some
sums high (tecmo `.local/work/gpu-host`, `models/project-50`). Paths: FS = football-scans, TSB =
tecmo-super-bowl.

## Summary

- **FS** is mostly on policy for what block-store holds (Parquet layer packages, manifests, a
  catalog, `asset.json`, budgets in `docs/storage.md`). The gaps are around it: 10,498 JSONL files
  (17.7 GiB) against 676 Parquet files (0.3 GiB) in the archive's `labels/`; about 25 call sites in 8
  packages open the 20 GiB `blocks.sqlite` with their own `sqlite3.connect`; embeddings is a second,
  hand-made store (npy/npz plus `MANIFEST.sha256`); sidecar TSV/CSV in `region-model` and
  `block-type-model`; and `docs/storage.md` is stale (layers 2.6 GiB documented, 5.1 GiB real;
  `.archive/store-slices` 16 GiB has no row).
- **TSB** has no store and no Parquet at all (8 files, 0 MB). Its datasets are CSV
  (`unified-player-data`, 126k rows), 92,712 JSONL files (about 30 GiB by directory), 20 SQLite
  files (14 GiB), npz/pickle/pt. Every dataset has its own layout, version rule (`-prev` folders,
  hard-link snapshots, `-v12`/`-v13` file names, `@2` suffixes) and owner-by-habit (a 309-file
  tool package). Readers use literal `.local/...` paths (a guard allowlist is shrinking them).
- The 200 GiB `.archive/research` and 24 GiB `.archive/project-53` in TSB are the biggest
  unclassified bytes; 52 GiB of `.local/work` (29 GiB `gpu-host`) is the biggest local weight.
- Cross-repo shadow coupling: FS `.local/tecmo` and `.archive/tecmo`/`corpus` are symlinks into
  TSB; TSB reads FS's `documents-release`, `embeddings` and a block-store snapshot by archive path
  (`external-assets.json`, `packages/local-paths/docs/external-assets.md`).

---

# football-scans

## 1. Datasets

| Dataset | Writer | Format | Official copy | Retention | Readers |
| --- | --- | --- | --- | --- | --- |
| Live block store (`.local/store/blocks.sqlite`, 12G on disk; docs say 19.4 GiB budget) | block-store ingest and layer builds (`block_store/db.py:76`) | SQLite WAL | snapshot `.archive/store-snapshots/blocks-2026-11-11` (19G) (`docs/storage.md:200-210`) | keep, record `this`; current build + next + live engines (`store-policy.md`) | block-store plus ~25 direct openers (section 2) |
| Layer packages `.archive/layers/<layer>/<build>/` (5.1G; local `.local/layers` 5.0G) | `block_store/layer_package/publish.py:210` | Parquet + `manifest.json` (shape 3) | archive (record `this`) | immutable; retire via `retire.py` | block-store reader, `balanced.py`, `reframe.py` |
| Store slices `.archive/store-slices` (16G, 16 folders `block-type-annotate-*`, `continuation-*`, `documents-*`) | `block_store/read_slice.py:75`, `trial.py:82` | SQLite files | unclear: no `docs/storage.md` row | none stated | annotate and stage jobs |
| rapid-coverage layers | `rapid-coverage/publish.py:169` | Parquet + `MANIFEST.sha256` | archive | per layer | `rapid-coverage/reader.py:33` |
| Embedding products `.archive/embeddings` (34G; 14 folders) | `embeddings/product.py:97`, `lead_pack.py:76`, `legacy.py:66` | `items.parquet` + `vectors.npy`/`.npz` | archive, "never HF"; which product is current: unclear | none stated | `embeddings/reader.py`, `replay/index.py:59`, `best-blocks/embed.py:63` |
| Labels `.archive/labels` (60G: continuation-model 37G, block-type-model 15G, best-blocks 3.1G, region-model 1.7G) | `rig_core/dataset.py:152`, region-model `dataset/build.py:451`, others | JSONL ledgers (10,498 files, 17.7 GiB) + 676 Parquet | archive; HF lane planned | keep | trainers, 5090 jobs |
| Annotations `.archive/annotations` (8.8G) | best-blocks `annotate.py:157`, region `block/annotate.py:454` | Parquet parts + manifest | archive | per model version | `rig_core/layers.py:67` |
| Models `.archive/models` (35G), `offload` 1.2G | trainers | weights (`.pt`, safetensors) | archive, HF later | keep | scorers |
| Documents release `.archive/documents-release` (43G) | `documents/release.py:139` | Parquet + `current.json` | HF `heygrady/football-scans-documents@1f3c1d3` (verified 2026-11-15) | stages kept | `documents-reader/current.py:57`, TSB |
| Keyed text, pages, OCR (`keyed` 6.3G, `pages` 6.1G, `ocr` 6.3G) | `tools/keyed-collect`, `ocr-paddle` | JSONL/JSON/images | archive (record `this`) | keep | block-store ingest |
| Work folders `.local/work/*` (7.6G, 25 folders) | one-off job tools | JSONL 854 MB, JSON 616 MB (20,318 files), Parquet 1.5G, npz 1.3G, SQLite 1.1G, pickle 522 MB | none (scratch) | 20 GiB budget, leases | the job that made them |
| Caches `.local/cache` (2.3G page-images; page-eligibility JSON; stanza) | `page-images`, `page-skip` | JSON, images | rebuildable | 3 GiB | named tool |

## 2. Stores and shadow stores

- **block-store** is the reference store (`packages/block-store`, 8.5k lines under `src/`):
  `.partial` writes, catalog, names, verified copies, retire, snapshot. Adoption is planned
  (block-store-adoption.md); not re-planned here.
- **Direct openers of the store file, bypassing block-store's reader**: `sqlite3.connect` in
  region-model x12 (`features/block/reader.py:46`, `features/dataset/build.py:311`,
  `edges.py:197`, `lanes/run.py:230`...), best-blocks x5 (`bulk.py:74,92`, `rebase.py:221`,
  `trial.py:36`), ad-mask-model x2 (`features/dataset.py:68`), page-skip x2
  (`paddle_balanced/pages.py:56`), continuation-model (`miner/store.py:41`), documents
  (`scratch.py:44`). ADR 0021 says nothing outside the store opens its files by path;
  `readers_audit.py` exists to find these, which is evidence the habit is known.
- **Embeddings is a second store**: own layout, own `MANIFEST.sha256` sidecar, own version rule
  (recipe id), own pins (`lead_pack.py:44`), `backfill_libraries` rewriting a published manifest
  (`product.py:149`). Its read path is good (memmapped npz, `embeddings/npz.py:15`).
- **Label datasets**: five-plus builders each write their own `manifest.json` shape in
  region-model, best-blocks, splitter, ad-mask, block-type (manifest-inventory.md covers the
  shapes). The datasets themselves live outside any store: JSONL ledgers with in-place appends
  (`region-model strokes.py:125`, `appends.py:151`, `flow_answers.py:430`).
- **Cross-repo**: `.local/tecmo` and `.archive/tecmo`, `.archive/corpus` symlink into TSB
  (`docs/storage.md`, rows marked `external:tecmo-super-bowl`).

## 3. Off-policy formats

| Format | Where | Size | Note |
| --- | --- | --- | --- |
| JSONL as dataset | `.archive/labels` 10,498 files; `.local/work` 1,212 files | 17.7 GiB; 854 MB | training ledgers and populations (`labels/best-blocks/bulk/population.jsonl`); not "human-read append-only" |
| TSV/CSV as dataset | `region-model dataset/build.py:248,372,374`, `features/edges.py:248`, `lanes/run.py:394`, `holdout.py:121`; `block-type-model scheme5/heal_pick.py:114`, `miner/*rank.py`; `document-splitter-model aside_scope_measure.py:86` | 163 TSV, 40 MB | holdouts, edges, review picks read back by pandas/csv (`proposer/r2.py:66`, `block/r2_run.py:54`) |
| npz/npy | `embeddings/*`; `best-blocks` `bulk.py:295` `features.npy`, `embed.py:63` | `.archive/embeddings` 34G; `work/best-blocks/cache/vectors.npz` 601 MB | vectors are the legit exception only with a measured reason; none written |
| Pickle, `.pt` | `.local/work` | 200 files 522 MB; 148 files 778 MB | `.pt` are model state; pickles unexplained |
| Ad-hoc SQLite | `.local/work/paddle18-rebase/{t1x,tier1}.sqlite` (405M, 393M), `settings-*.sqlite` 114M x2, `vl18-trial/trial.sqlite` 114M; `.archive/store-slices` 16G | 1.1 GB local | trial/slice copies of the store, each with its own name |
| JSON blobs | `.local/work` 20,318 files | 616 MB | per-page evidence, receipts |

## 4. Whole-dataset reads (biggest first)

1. `best-blocks/bulk.py:295` `np.load(BULK / "features.npy")` (no mmap; `hard.py:68` and
   `rebase.py:138` mmap the same file) and `embed.py:63` `np.load` of each `vectors.npz`, held
   in memory (601 MB cache, up to the 34G embeddings archive by source).
2. `bulk.py:~285-300` `population.jsonl` read whole into `pop` (path `.archive/labels/best-blocks/bulk/`).
3. `embeddings/index.py:65` `pq.read_table(path)` with no columns; `lead_pack.py:149`.
4. Unfiltered `pq.read_table(...).to_pylist()`: `document-splitter-model features/inputs.py:95`,
   `best-blocks/dataset.py:113`, `region-model dataset/splitter_heal_build.py:112`,
   `rekey_r5.py:174`, `sweep_fit.py:80`, `reread_candidate.py:166`, `holdout.py:100-101`
   (`pd.read_parquet` both).
5. block-store's own: `skip_view.py:85` (a per-source part into a dict, small),
   `reframe.py:142-148` (blocks columns to Python lists), `balanced_score.py:38`
   (`read_table(...).to_pylist()`), `layer_package/reader.py:178` (`sort_by(...).to_pylist()`).
   Per-source parts are small; these are not the data-size problem.
6. 41 `fetchall()` calls and 304 whole-table reads in total (`grep` of `packages`, `tools`,
   `apps`); the 20 GiB store itself is read through SQL with predicates, which is fine.

Most whole reads touch per-source parts (KB to MB); the memory risk is in items 1 to 3.

## 5. Unclear official versions

- `.archive/embeddings`: `core-block-vectors-2026-11-07`, `-11-08-gaps`, `-11-08-r2`,
  `-11-08-si2000`, `-11-09-retexted`, `-11-09-si2000-retexted`, `-11-19-parity`,
  `-11-20-r5-blank`, `-11-20-r5-retexted`, `-12-04-vl18-t1x`, plus `qwen3-2026-11-07` (7.6G) and
  `qwen3-mlx8-legacy-v1` (15G, "may be trimmed"). No retired marker; `best-blocks/embed.py:55`
  merges several products and raises `DuplicateBlock` on overlap (the supplement mechanism is the
  version rule).
- `.archive/layers`: `paddle-balanced-skip-v3-r2/r3/r4` and `paddle-balanced`, `-r2`..`-r4`; which
  is current is in the catalog, not on the folder.
- `docs/storage.md` is stale: layers "2.6 GiB, 10 builds" (real 5.1G); `store-slices` and
  `datasets` rows missing; the local store is 12G against a 19.4 GiB budget row.
- `.archive/documents-work` (2.7G, "cleanup candidate"), `pages-superseded`, `offload`: marked
  candidates, never decided.
- Producing code in research folders: none found; `tools/rented-gpu` (9 `sqlite3.connect`) writes
  job receipts that other packages read.

## 6. Code location problems

- Direct store openers in 8 packages (section 2) are the main one: domain packages hold store
  knowledge (table names, column sets).
- Label dataset builders live in model packages (`region-model features/dataset/*`) with their own
  manifest writers; there is no dataset package owning "label dataset" as a type (it is
  `rig_core/dataset.py` in vibes-model).
- `packages/best-blocks` holds a store-like cache (`work/best-blocks/cache`) written by `embed.py`.

## Glide path: football-scans

Already on policy: layer packages as Parquet with manifest, catalog and names in SQLite, `.partial`
writes, verified copies (`push`/`checkout`), retire with a readers audit, `asset.json`, budgets in
`docs/storage.md`, snapshots with sha. Block-store adoption of the library is its own plan.

| # | Item | Why | Shape | Depends on | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | Refresh `docs/storage.md` and give every `.archive` top-level a row (store-slices, datasets), and mark the current embedding product and layer builds | Cheapest; the doctor and every later plan read it | Edit the table; no data moves | none | S |
| 2 | Route the ~25 direct store openers through block-store readers | ADR 0021 boundary; unblocks any store change (retire, vacuum, library) | Add public read functions where `readers_audit` lists a use; move one package per change; keep the old call until the reader exists | block-store public surface (importer burndown in adoption phase 5) | L |
| 3 | Labels: JSONL ledgers to Parquet versions (17.7 GiB to a fraction) | Biggest off-policy bytes; the archive is the record | Per dataset: write Parquet next to the JSONL via DuckDB/pyarrow, verify row counts and a content hash of the key columns, repoint the reader, retire the JSONL after one release. Appended ledgers keep JSONL as the raw ledger and add a Parquet view. Never in place | owner decision: which ledgers are "human-read append-only" (keep) and which are datasets; dataset manifest shape (store library) | L, per dataset M |
| 4 | Decide the embeddings products: pick current, mark the rest retired (`retired.json` or catalog state), then move manifests to the library shape | 34 GiB with no answer to "which is official" | Record the pin each consumer uses; retire by copy to a retired folder then delete after verify | **owner**: which products are final; `store@0.3` | M |
| 5 | Memory-safe reads of the three big loads (`bulk.py:295`, `embed.py:63`, `embeddings/index.py:65`) and column/filter pushdown for the unfiltered `read_table` list | Stops loads that scale with the corpus | `pq.read_table(path, columns=..., filters=...)` or DuckDB; mmap for npy; measured first (policy: a tool change needs a measurement) | none | S each |
| 6 | Sidecar TSV/CSV (holdouts, edges, picks) to Parquet or into the ledger manifests | Off-policy format, small bytes; do by touch | When the writer next changes | none | S |
| 7 | One owner for ad-hoc SQLite trials and slices (`store-slices` 16G, `paddle18-rebase/*.sqlite`) | Duplicated store copies with no version rule | Treat as derived views of a build: record build and code in a manifest; delete expired ones | owner decision on keeping the slices for replay | M |
| 8 | Label dataset builders adopt one manifest writer | Five shapes today | Inventory table already exists; follow manifest-burndown.md | store library 0.3 | L (already planned) |

---

# tecmo-super-bowl

## 1. Datasets

| Dataset | Writer | Format | Official copy | Retention | Readers |
| --- | --- | --- | --- | --- | --- |
| Unified player data `.local/database/unified-player-data` (1.2G, 76 year folders `<year>/all.csv`, plus audit JSON) | `tools/scouting-report-mining/.../unified_build_compare.py` (stage, promote), `tools/draft-picks/main.ts:432` (jsonl) | CSV per year, JSON audits and ledgers (`person-key-ledger.json`) | `.local` is the working copy; `.archive/database` 10G holds "an older copy" (`docs/storage.md`); the official version is unclear | `-prev` (864M, rollback), `-prev-<stamp>` hard links, `-promotions/` receipts | 159 files reference it (`docs/core/features/unified-player-data.md`) |
| Person references `.local/data/person-references` (3.2G) | corpus-build tools | JSONL: `beta3-questions-v4-units3.jsonl` 1.96 GB, `beta3-lean-documents-*` 608 MB, `beta3-lean-chains-*` 433 MB, `finder-units.sqlite` 222 MB, with `.offsets.json` | `.local` (keep) | superseded files moved | `tools/corpus-build-snapshot/release_lean.py:103` |
| Chain reference units `.local/data/chain-reference-units-v12/v13.jsonl`, holdouts v12/v13 JSON, `.build.py` in the data folder | script kept beside data | JSONL + `.manifest.json` per file | `.local/data` | version in filename | chain-model |
| Claim-relevance embeddings `cache/claim-relevance-embeddings` (7.1G) | mining tools (writer not traced) | SQLite3 (one 7.2 GB file) | `.local`, "must stay local (USB WAL stalls)" | keep | release, ML API |
| Prediction store `cache/prediction-store/store.sqlite` (1.7G) | `scouting-report-mining/prediction_store.py:132` | SQLite | cache, rebuildable | self-pruning | releases |
| Project 46/47 indexes `cache/project-46/search-index.sqlite3` 1.2G, `project-47/learned-scores/predictions.sqlite` 987M | project-46/47 tools | SQLite | `.local` keep (live) | none | Astro apps |
| Work folders `.local/work` (52G: `gpu-host` 29G, `stage-rigs` 4.4G, `chain-groups` 3.0G, `stage-d-*` ~5G, `item-256*` ~4G) | per-run tools, pods | JSONL (dataset.jsonl 478M, pool/views 1.2G, spans 590M), `.tar` downloads 915M, weights | none; scratch | `README.md` first-line designation | the run |
| Models `.local/models` (3.2G), `.archive/models` (44G) | training tools | `.bin`, safetensors | `.archive` | keep | reviewers, releases |
| Review ledgers `.local/review-ledgers` (310M), identity-gold, identity-review | review apps | JSONL | `.local` (labels) | keep | trainers |
| Sources `.local/raw/<year>` (1.1G), `database/{madden-*,pfr-*,combine,nfldraftbuzz}` | `packages/source-*`, `tools/pfr-*`, `tools/madden-*` | HTML/JSON/CSV as fetched; CSV tables | `.archive/raw` | keep | unified build |
| Editions `.local/editions` (549M), `release-runs` | `tools/edition`, `tools/rom-build` | ROM files, JSON | `.archive/editions` | keep | apps |
| `.archive/research` (200G, 27 project folders), `project-53` (24G), `scratch` (16G), `cache` (27G) | research projects | mixed | `.archive` | unclassified | unclear |
| External: FS `documents-release`, embeddings, block-store snapshot | football-scans | Parquet, npy, SQLite | FS archive/HF | FS retention | `external-assets.json` through `packages/local-paths` |

## 2. Stores and shadow stores

- No package is a store. The nearest: `packages/stage-receipts` (digests, `blob_store.py`,
  `manifest.py`, completion manifests: a receipt mechanism, not dataset storage),
  `packages/local-paths` (path resolution, archive link guard, external asset pins),
  `tools/local-storage` (copy to archive, free-space), `packages/file-system`, `packages/lru-cache`.
- **Shadow stores** (each its own layout and version rule):
  - unified-player-data: stage then promote with `-prev` rollback and hard-link snapshots
    (`unified_build_compare.py`; `docs/storage.md` "rollback" row).
  - the prediction store (`prediction_store.py`, `prediction_store_seed.py`), the facts cache
    (`identity-model features/evidence/facts_cache/{store,lifecycle,rows}.py`), the candidate
    cache (`candidate_cache.py:95`), the file digest cache (`stage-receipts/file_digest_cache.py:41`),
    `evidence_shard_queue.py:104`, `evidence_pod.py` (9 connects): five-plus SQLite stores, each
    opened by its own code.
  - corpus release: `tools/corpus-build-snapshot` manifests (`release.py`, `release_lifetimes.py`,
    `resource_admission.py`), with its own admission profiles by memory (4 to 13 GiB).
  - `.local/data/chain-reference-units-v13.{jsonl,manifest.json,build.py}`: dataset, manifest and
    its producing script side by side with the version in the file name.
- `tools/scouting-report-mining` (309 files in one package) owns most of the pipeline code and
  data by habit (unified build, prediction store, evidence pods, article assembly): a tool
  package acting as the repo's data owner.

## 3. Off-policy formats

| Format | Where | Size |
| --- | --- | --- |
| JSONL as dataset | 92,712 files: `work/gpu-host` 15.8 GiB (4,704), `data` 4.4, `work/stage-rigs` 3.4, `chain-groups` 3.0, `stage-d-scored-merged` 2.9, `cache` 2.8 (78,545 small files) | about 30 GiB unique by directory |
| CSV | 2,369 files; `database/unified-player-data/<year>/all.csv`, `football`/madden tables; read by `csv.DictReader` (`player-ratings-model combine_dataset.py:146`, `production-ratings role_evidence.py:137`) | 2.2 GB |
| JSON blobs | 94,429 files (audits, ledgers, crosswalks; `person-key-ledger.json`) | 3.8 GB |
| SQLite, ad hoc | 20 files: 7.2 GB embeddings, 1.7G, 1.2G, 987M, 222M, ... | 14 GB |
| npz/pickle/pt/`.bin` | `player-ratings-model` `combine_model.py:933` etc. (`np.load(..., allow_pickle=False)`), `joblib` (4 files), `torch.save` (`span-models item_linker/train.py:207`); 37 pickle files 139 MB, 56 npz 511 MB | 1.4 GB (excluding weights) |
| Parquet | 8 files, 0 MB | none |

## 4. Whole-dataset reads

- `release_lean.py:103` pins 1.96 GB, 608 MB and 433 MB JSONL donors; `resource_admission.py:196-245`
  budgets 4 to 13 GiB of RAM per stage, i.e. whole files held in memory by design. The
  `.offsets.json` beside the 1.96 GB file is a hand-made row index (what Parquet row groups give).
- The 7.2 GB embedding SQLite is read per text (fine) but there is no manifest or schema version.
- Pattern counts: 429 `read_text().splitlines()` loops, 637 `json.loads(line)`, 27 `fetchall()`,
  1,068 `json.load` (Python), 11 `readTextFile` (TS), 677 `.jsonl` mentions in `.ts`. Biggest by
  data: `work/stage-rigs/item/bulk/pool-all/views.jsonl` 1.2 GB, `work/stage-d-ratings-plan-v3/v4`
  `spans.jsonl` 590 MB x2, `work/claim-reader-dataset-shared-v1/dataset.jsonl` 478 MB.
- `unified-player-data`: 126k rows read from CSV by every consumer, filtered after load
  (small bytes, but 159 callers).

## 5. Unclear official versions

- `unified-player-data` versus `-prev` versus `.archive/database` older copy: three "current-ish"
  sets; the promotion receipts are in `unified-player-data-promotions/`.
- Duplicated model weights: `models/project-50/span-linker-build13/{training/selected,promoted}`,
  `-anchors-v1/promoted`, `work/gpu-host/glirel-build14-shared-v1/...` all 1.78 GB `pytorch_model.bin`
  (hard links in `models/`, copies in `work/gpu-host`).
- Work folders by version in the name: `item-256`, `item-256@2-combined-folds`, `...-oof`,
  `...-linker-v1`, `stage-d-ratings-plan-v3`, `-v4`, `chain-decide-stage-d-merged-v2`. No retired
  marker; no current pointer.
- `chain-reference-holdout-v12/v13/v13-new/v13-v12part.json` in `.local/data`.
- Producing code in research or beside data: `.local/data/chain-reference-units-v13.build.py`;
  `tools/project-47..54` (project-numbered tools that write production caches).
- `.archive/AGENTS.md` says most `.local` top-level dirs are symlinks to their twin; `.local/AGENTS.md`
  says no symlink onto the archive (owner rule 2026-10-14): they disagree. `docs/storage.md` has a
  retired banner (2026-12-01) and describes deleted code.

## 6. Code location problems

- Data code in a 309-file tool package (`tools/scouting-report-mining`) that production reads
  (releases pin its outputs).
- `tools/project-N` folders as owners of live indexes (`cache/project-46`, `project-47` are read by
  the Astro apps).
- Literal `.local/...` paths in release configs (`release_lean.py:103`); `packages/local-paths`
  has a guard and an allowlist that "only shrinks", the beginning of an owner/reader rule.
- `packages/unified-player-data` is a TS package with the PRIMER; the data writer is in another
  tool (`unified_build_compare.py`): writer and reader packages differ.

## Glide path: tecmo-super-bowl

Far off policy. The first three moves create no new store package; they make the data known.

| # | Item | Why | Shape | Depends on | Size |
| --- | --- | --- | --- | --- | --- |
| 1 | **Dataset register**: one table in `docs/storage.md` (or `docs/datasets.md`) naming each dataset above with owner, format, official copy, retention, sharing class; fix the stale banner and the two disagreeing AGENTS.md | Policy items 1 to 3 and 6 need an answer before any move; costs no bytes | Read-only; the owner answers the "unclear" rows | **owner** (which copy is official: unified data, models, `.archive/research` projects) | S |
| 2 | **Retire work-folder and duplicate bytes**: `work/gpu-host` 29G, the `item-256*` and `stage-d-*` families, duplicate weights | Largest reclaimable size, no format change; the disk floor is 15 GiB | Per family: verify an official copy exists in `.archive`, archive a manifest-less copy, then delete; the existing `tools/local-storage` lifecycle does the copy | move 1; **owner** approval to delete | M |
| 3 | **First Parquet dataset: `unified-player-data`** (126k rows, CSV per year, 159 callers) behind one reader | Most-read dataset, small bytes, clear owner (the unified build), schema is already described in `PRIMER.md` | Add a Parquet writer beside the CSV in `unified_build_compare stage`; one `unified_player_data` reader (Python and TS through DuckDB) with filters (`year`, `person_id`); verify the Parquet against the CSV (row count, key columns hash); repoint callers by touch; keep `-prev` as the first real version history (manifest with schema_version); retire the CSV after one promote | move 1; a python store template (below) | M |
| 4 | Person-reference and chain-reference JSONL (4.4 GiB in `.local/data`) to Parquet versions with manifests; drop `.offsets.json` | Biggest off-policy bytes with a known reader (`release_lean.py`) | Same write-verify-repoint-retire; DuckDB scans give row-range reads | move 3's pattern | M |
| 5 | SQLite caches get a declared schema and `schema_version` (`prediction-store`, facts cache, candidate cache, embedding store): they are working stores, so keep SQLite, add the manifest | Policy allows SQLite here; the gap is the missing declaration | Add a `user_version` and a docs table; no data move | none | S each |
| 6 | Promote `tools/scouting-report-mining` data code into named packages (prediction store, unified build) | Owner-by-habit becomes owner-by-package | `split-file` and `package-create`; no behavior change | moves 1 and 3 | L |
| 7 | Classify `.archive/research` (200G, 27 projects) and `project-53`/`scratch` | Unclassified 240 GiB on the record drive | `archive-upkeep` tagging, one `asset.json` per project; HF or delete decisions | **owner** | L |
| 8 | Stop reading FS's archive by path: consume FS data through block-store/embeddings readers or published HF/R2 versions | Cross-repo shadow coupling (`external-assets.json`) | Pin by version and sha, not by path | FS items 2 and 4; `cross-repo` skill | M |

---

## For the py-store template

Only what these two repos show.

1. **Reader API with pushdown and columns by default**, plus a memory-safe path (iterate batches,
   mmap for arrays). FS has 40+ unfiltered `read_table(...).to_pylist()`; TSB sizes RAM per stage
   (`resource_admission.py`) because whole files are the default.
2. **A boundary check** that finds direct opens of the store file or folder (block-store's
   `readers_audit.py` exists because 25 call sites opened `blocks.sqlite`; TSB has none). Ship it as
   a template test.
3. **Manifest with `schema_version`, sha per file, code, inputs** from `write_version`
   (`.partial`, verify, rename). TSB's `-v12`/`-v13`, `@2` and `-prev` folders, and FS's five
   manifest shapes, are what a missing common writer produces.
4. **A "current" pointer and retired state**: FS embeddings (14 products) and TSB work families
   have no answer to "which is official". Names with history (block-store `feed_names`) and a
   `retired` marker are needed from day one.
5. **A format gate**: JSONL, CSV and pickle outputs are the default in both repos (17.7 GiB of
   JSONL labels against 0.3 GiB Parquet; 0 Parquet in TSB). The template's writer should offer
   Parquet only, and an append ledger helper (JSONL ledger plus a Parquet view) for the real
   append-only case.
6. **A SQLite working-store helper** (WAL, `user_version`, read-only URI, `immutable` for
   snapshots): both repos hand-wrote it dozens of times (FS 40 connects, TSB 40+) with different
   timeouts.
7. **Registry of datasets with owner, home, retention and sharing class**, checked against
   `docs/storage.md`: both repos' storage docs are stale or retired relative to disk.
8. **Copy and checkout with `asset.json`** (FS has it in block-store; TSB's `tools/local-storage`
   and `local-paths` solve path resolution only) and a **path resolver** so no code holds a
   literal `.local/` or `.archive/` path (TSB's guard allowlist shows the migration cost).
9. **Cross-repo reads by pinned version**, not by archive path: both repos symlink or pin into
   each other (`external-assets.json`).
