# Shadow and hidden domains: what pins jobs to the Mac

Surveyed 2026-11-08 (read only). A **hidden domain** is a resource jobs depend on that no
policy names: no home, version, remote or docs. A **shadow domain** is one that exists in
practice, done by hand or by a side tool, outside the package or policy that should own it.
Sizes are from `du` and `ls` that afternoon.

## The pins, as the code states them

The environment plans in football-scans' model packages say why their verbs do not run on the
worker. Each reason names an asset with no portability policy:

| Package and verb | Plan for `worker` | The asset behind it |
| --- | --- | --- |
| `block-type-model` (`cli.py`) | "no-op: reads the block store and the archive on the owner's machine" | block store (1), OCR outputs (6) |
| `page-skip` (`cli.py`) | "no-op: reads tecmo's archive and the embeddings product on the owner's machine" | tecmo archive research (2), embeddings (4) |
| `page-skip` and `best-blocks` miners | "no-op: reviewer calls and the store are on the owner's machine" | block store (1); reviewer quota is a real local pin (agent class) |
| `best-blocks` trainer | local only (`test_miner.py`: "the trainer is local only") | label datasets (5), block store (1) |

The workaround in use is **export, run, import**: the Mac exports a bundle from the store
(`embed_inputs.py`, block-type's LiLT `export`), uploads it as `${INPUTS}`, the 5090 runs, the
Mac pulls and imports. It works, and it is the shadow version of declared inputs: every job
reinvents the export, and each bundle is unversioned.

## The inventory

| # | Resource | Where, size | Kind | What is missing | Proposed policy |
| --- | --- | --- | --- | --- | --- |
| 1 | **Block store SQLite** | `.local/store/blocks.sqlite` 27 GB + 1.4 GB WAL, Mac internal disk | hidden | No version, no snapshot policy; backup `.archive/store-backups/blocks-2026-11-06-pre-keyed.sqlite` is two days and one load stale; no replica; the reason three packages no-op on the worker | Versioned read-only snapshots (`VACUUM INTO`) to the archive with a manifest and schema sidecar; replica on the 5090 by version; jobs read a snapshot; the live store keeps one writer. Where full rebuilds run: owner decision 2 |
| 2 | **tecmo's archive research, read by our code** | `block_store.layers.TECMO_ARCHIVE` default `/Volumes/Archive/.../tecmo-super-bowl`, `research/project-44/marker-pages`; page-skip reads tecmo's archive too | hidden, cross-repo | An absolute path into another repo's archive; no version, no manifest, no statement of what we read | Name each as a tecmo-owned asset with a version and manifest (tecmo's ticket); or, where the data is already loaded into our store, read the store snapshot instead and drop the path |
| 3 | **The corpus replica on the 5090** | `~/gpu-jobs/football-scans/shared/corpus` 8.6 GB (180 sources) and `shared/pages` 6.1 GB (71); rsynced by hand 2026-11-07 on the owner's word | shadow | No manifest, no version, no re-sync rule; lives under our repo root though tecmo owns the corpus; tecmo keeps its own `shared/tecmo-archive` | Asset `corpus` (tecmo) and `keyed-pages` (ours) with manifests; this copy verified and adopted as version 1; a shared host asset root (owner decision 3) |
| 4 | **Embeddings products** | `.archive/embeddings/` (core-block-vectors 2026-11-07 and -08-gaps, keyed-text-vectors, qwen3-2026-11-07, qwen3-mlx8-legacy-v1) | hidden (for portability) | Dated and with `MANIFEST.sha256` (good), but no replica rule; made on the 5090, then pulled to the Mac and the archive, so a 5090 job that needs them must re-upload | Replica on the 5090 by version; a product made there stays there as a replica as well as coming home. Never HF (existing rule) |
| 5 | **Label ledgers and datasets** | `.archive/labels/{best-blocks,block-type-model,page-skip}`, `.archive/datasets/{best-blocks,page-skip,paddle-balanced-page-skip}`; working copies in `.local/work/best-blocks` (7.5 GB) | off policy | No HF dataset repos (policy says one per model, a tag per version) | Push each dataset version to its private HF dataset repo (`assets push`); the 5090 pulls by tag |
| 6 | **OCR outputs** (Paddle, Marker) | `.archive/ocr/` (paddleocr-vl-1.6, -r2, -r3, marker-2.0-gpu, -parity, rescan-trim-loops, runpod, superseded) | hidden (for portability) | The record and the input to every store build; one copy on one USB disk; no manifest at the root; not on the 5090, so a store rebuild cannot run there | Manifest per run root; replica of the current reads (r3, marker-gpu, parity) on the 5090 for store builds; the second copy is owner decision 4 |
| 7 | **Model weights** | `.archive/models/<model>/` with `registry.json` (best-blocks v1-v6, block-type v24, page-skip v6, v6.1, paddle-balanced page-skip v1, region-model proposer) | off policy | No HF model repos; jobs upload weights from the Mac (`${WEIGHTS}` in `block-type-lilt.json`); best-blocks pair weights were never kept (football-scans ticket 261108-models-pair-weights-kept) | Push each registered version to its private HF model repo; 5090 jobs pull by tag into `shared/hf` |
| 8 | **The crop cache** | `~/gpu-jobs/football-scans/shared/crop-cache` 217 GB, on the 5090 only | shadow, but sound | Keyed by input hash (good); no size cap, no prune rule, no README on the host | A declared cache: README line, cap, prune command; never synced |
| 9 | **Host envs** | five venvs on the 5090 (vllm 11 GB, ocr 9.6, marker 7.9, pair 4.9, embed 4.8, block-type 4.7) plus uv cache 30 GB | shadow | Each built by a setup script with its own pinned wheel list, beside the package's lock | Env from the package lock plus a Containerfile; venvs named by lock digest; prune old ones |
| 10 | **The background queue** | `marker_queue.py loop` as a `nohup` process on the Mac, pid in `.local/rented-gpu-inputs/` | shadow scheduler | The 5090's idle work depends on the laptop being awake; the policy (submit-on-idle) is sound | Move the loop to the host as a self-resubmitting Slurm job (owner decision 5) |
| 11 | **Run outputs left on the host** | `~/gpu-jobs/football-scans/runs` 34 GB | missing policy | `clean` exists but no retention rule | Clean after verify plus 7 days (proposed) |
| 12 | **Local staging** | `.local/work` 22 GB (best-blocks 7.5, documents-carry 5.8, qwen3-products 3.4, swap 1.0) with the disk at 19 GiB free | missing policy | Big outputs stage here before the archive | Big outputs pull straight to the archive; staging only for small things; a disk-upkeep pass now |
| 13 | **tecmo's Qwen3 claim-relevance store** | tecmo `.local/cache/claim-relevance-embeddings/` 7.1 GiB, hot SQLite, MLX 8-bit | real local pin | Pinned by its MLX backend (Mac only) and its WAL (never on USB); a rebuild costs hours, so it is a dataset, not a cache | Keep local while MLX; a snapshot rule like the block store; the vectors we produce for tecmo on the 5090 (qwen3-2026-11-07) are the portable path |
| 14 | **The local guard** | football-scans `vibes.json` `local` (24 GiB, reserve 6, disk 15) with no tool; tecmo has `resource_admission.py` and `machine:headroom` | shadow | Budget declared, enforced only by agents reading the log | Port tecmo's admission into the scheduler; football-scans uses it in phase 1 |
| 15 | **The ledger format** | football-scans `AGENTS.md` names `GPU busy` and `BUSY (both heavy slots)`; tecmo's log now uses `heavy busy (HH:MM, about N min, ~X GiB peak, GPU\|CPU)` | drift | Two forms for one shared ledger | One form, owned by the scheduler's local lease (it writes the line); `AGENTS.md` points to it |
| 16 | **Two `gpu_host.py`** | tecmo and football-scans `tools/rented-gpu/`, copied 2026-11-05, now diverged (page pulls, image tags, roots) | shadow domain | A shared tool living as two copies | One scheduler package (phase 2) |

## What is a real pin

Not everything local is a hidden domain. These stay local by policy, and say so:
- **Reviewer calls** (agent class): they spend the owner's plan quota, through tools on the Mac.
- **The live writer of a hot store** until it has a snapshot policy (block store, Qwen3 SQLite).
- **MLX and MPS jobs**: the accelerator is the Mac's.
- **Anything reading the archive directly**: the archive is mounted only on the Mac. Such a job
  is a sync (archive to replica), not a compute job.
