# Roadmap

Phase 1 changes no tooling shape: today's `gpu_host.py` stays, and the large dataset runs get
the inputs they need on the 5090. Phase 2 builds the scheduler package from what phase 1 proved.
Phase 3 brings RunPod back on the same spec. Each step names its owner repo and a done-when.

## Phase 1: today's large runs portable to the 5090

Goal: a block-store build, a model training run and an embeddings run each start on the 5090
from versioned inputs, with no upload from the Mac beyond code and a small bundle.

| Step | Owner | Done when |
| --- | --- | --- |
| 1a. Corpus and keyed-pages manifests; verify the 2026-11-07 replica and adopt it as version 1; a documented re-sync command | football-scans (pages), tecmo (corpus manifest, or its go for us to write one) | `MANIFEST.sha256` at both homes; the replica verified on the host; `tools/rented-gpu/README.md` says how it syncs |
| 1b. Block-store snapshots: `VACUUM INTO` to `.archive/store-snapshots/` with manifest and schema sidecar; replica on the 5090 | football-scans `block-store` | a snapshot of today's store on the archive and the host; `block-store` docs say how and when to cut one |
| 1c. Embeddings products, label datasets and OCR run roots replicated to the 5090 by version | football-scans (`embeddings`, `page-skip`, `best-blocks`, `ocr-paddle`) | each has a replica named by version under the host asset root |
| 1d. Flip the worker no-ops: page-skip and block-type-model `worker: run` once inputs resolve; first runs: page-skip train, a block-store rebuild from a snapshot, an embeddings supplement | football-scans | three runs finished on the 5090, smoke first, outputs home on the archive |
| 1e. Outputs pulled straight to the archive; `runs/` retention on the host | football-scans `tools/rented-gpu` | a job's `download_to` can be an archive path, verified; `clean` after 7 days documented |
| 1f. Local admission lease, ported from tecmo's `resource_admission.py` | football-scans, from tecmo | heavy local jobs take a lease; the ledger line is written by it |
| 1g. HF pushes for registered weights and label datasets | football-scans models through vibes-model `assets push` | each `registry.json` version has an HF tag; 5090 jobs pull weights from HF |
| 1h. Disk relief on the Mac | football-scans | `.local/work` staging moved to the archive; above 30 GiB free (proposed target) |

Order: 1h first (the disk is near its floor), then 1b (the store is the biggest pin and its
backup is stale), then 1a, 1c, 1d. 1f and 1g run beside them.

## Phase 2: the scheduler as a vibes-repo package

| Step | Owner | Done when |
| --- | --- | --- |
| 2a. `packages/scheduler` (`vibes-scheduler`, Python, cyclopts CLI): job spec v1 schema, targets `local` (lease plus FIFO) and `worker` (ssh plus Slurm plus Podman), asset registry, manifests, `assets push/verify/prune`, output pull | vibes-repo | runs football-scans' phase-1 jobs unchanged in result; tests with a temp target and a stub `sbatch` |
| 2b. `vibes.json`: `assets`, `environments.worker:<name>` gains what `hosts.json` holds, `local` gains `heavySlots` and `heavyGiB` | vibes-repo `vibes-config` and `vibes-config-py` | schema and readers; pkg-doctor checks it |
| 2c. Adoption: football-scans and tecmo switch; both `gpu_host.py` copies retire (git history keeps them) | football-scans, tecmo | no `gpu_host.py` in either repo |
| 2d. rig-core `queue:<class>` submits through the scheduler; `lineage` READS and WRITES feed `inputs` and `outputs.home` | vibes-model | `queue:worker` no longer exits "not built yet" |
| 2e. The background queue on the host (owner decision 5) | vibes-repo (a `scheduler` feature), football-scans (its Marker queue policy) | the Marker parity loop runs while the Mac sleeps |
| 2f. A skill: `scheduler` (or a `toolchain` reference) with the environment guides and the asset rules from this project | vibes-repo | customers read the policy from the skill, not from this project |

## Phase 3: RunPod, then others

| Step | Owner | Done when |
| --- | --- | --- |
| 3a. `cloud` target on the same spec: prebuilt image per job family, network volume with asset replicas and venvs, the existing pod guards (one pod, deadline, watchdog, always terminate) | vibes-repo | one proven job runs on a pod with setup under a minute; owner's go per run |
| 3b. Others by need (vast.ai as a RunPod-like adapter; GitHub Actions for CPU builds) | vibes-repo | when a job needs one |

## Not in scope

No scheduler code, and no change to customer repos, until the owner reads this plan. No RunPod
use. No change on the 5090.
