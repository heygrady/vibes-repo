# The job contract: one spec, any target

A job is a file. It says what the job needs; a target either has it or refuses, naming what is
missing. The agent picks the target ("based on your mood at the moment rather than some
invisible constraint"); the spec never names a machine.

## What exists today

- **football-scans and tecmo `tools/rented-gpu/jobs/*.json`**: the de facto spec. Fields:
  `name` (with `${NAME}`), `authorization` (the owner's go, quoted), `max_hours`, `env`,
  `setup_script`, `run_script`, `uploads[] {root, dest, paths, exclude}`, `outputs_dir`,
  `download_to`, `page_marker`, `page_pull_seconds`, RunPod fields (`gpu`, `max_cost_usd`,
  `fallback_gpus`, `image`, `registry`) and a `host` block (`gpus`, `cpus`, `mem_gb`,
  `container` false | true | image | `{build: Containerfile}`, `time_minutes`, `nice`).
  `gpu_host.py` runs it on the 5090; `rented_gpu.py` ran it on RunPod.
- **rig-core (vibes-model)**: no job type. `shell.py` has per-command environment plans
  (`Command(run, where)`, `where` maps a class or instance to `run | queue:<class> | read |
  no-op: <reason>`); `queue` exits 1 with "the job scheduler is not built yet". The
  `model-package` skill states the contract in prose: a request names the model version, inputs
  by key and hash, and a priority; results land in a layer with a manifest; a failure is a
  visible row.
- **vibes-config**: the six classes, `EnvPlan`, `decide` and `guard`, detection (`--env`,
  `VIBES_ENV`, `SLURM_JOB_ID` gives worker, `RUNPOD_POD_ID` gives cloud, `CI` gives ci, a
  declared host, else local), `disabled`, `lease`; `vibes.json` `environments` and `admission`.

## The proposed spec (v1)

```jsonc
{
  "name": "page-skip-train-${NAME}",
  "why": "owner 2026-11-08: \"...\"",           // was `authorization`; required for worker and cloud
  "ticket": "261108-models-page-skip-train",

  "env": {                                        // how the job's code runs
    "uv": "packages/page-skip",                   // a workspace member: its lock is the env
    "container": { "build": "tools/rented-gpu/containers/embed.Containerfile" },
    "extra": { "CUBLAS_WORKSPACE_CONFIG": ":4096:8" }
  },
  "code": ["packages/page-skip", "packages/embeddings"],   // shipped each run, small

  "inputs": {                                     // assets by name and version, never by path
    "embeddings": "core-block-vectors@2026-11-07",
    "labels": "page-skip-labels@v3",
    "bundle": "${INPUTS}"                         // a small per-run bundle, uploaded (as `uploads`)
  },
  "outputs": {
    "dir": "out",                                 // relative to $JOB_DIR
    "done": "DONE",                               // per-part marker, pulled as it appears
    "home": "models/page-skip/${VERSION}",        // where it lands on the archive
    "receipt": "receipt.json"                     // optional per-item marker (was page_marker)
  },

  "resources": { "gpus": 1, "gpu_gib": 16, "cpus": 8, "mem_gib": 24, "disk_gib": 20,
                 "max_hours": 3 },

  "run": "python -m page_skip.paddle_balanced.cli train --out $JOB_DIR/out",
  "setup": "optional; idempotent; only what the env cannot express",
  "smoke": { "env": { "LIMIT": "50" }, "max_minutes": 10 },

  "targets": {                                    // optional narrowing; default: any that fits
    "ci": "no-op: reads the embeddings product",
    "cloud": "no-op: under 32 GB, the 5090 is enough"
  }
}
```

Inside the job, paths come from variables, not a rewrite of `/workspace` strings:
`$JOB_DIR` (this run's folder), `$SHARED` (the target's warm caches), `$ASSET_<NAME>` (the
resolved path of each input asset), `$HF_HOME`, `$UV_CACHE_DIR`. The runner sets them per
target; the same `run` line works on the Mac, the 5090 and a pod.

### The rules

- **Inputs are named assets at a version** ([assets.md](assets.md)). The target resolves each
  to a local path and checks its manifest digest. Missing or mismatched: the target refuses and
  names it ("refuse: worker:5090 has no core-block-vectors@2026-11-07; run `assets push`").
  That refusal replaces today's "no-op: reads ... on the owner's machine".
- **The env is the package's lock**, plus a Containerfile for system packages. A setup script
  that pins its own list of wheels (as `embed_setup.sh` does today) is a second, drifting
  dependency list; it goes away where a lock can carry it. A requirements file the package
  ships (`block_type_model/lilt_gpu/requirements.txt`) is fine.
- **Resources are declared, and every target checks them**: Slurm gets them as the request;
  the local lease admits on `mem_gib` and `disk_gib`; a pod is sized from them. A job without
  `mem_gib` is not admitted locally.
- **A smoke step is required** for a job's first run on a target, and after its env changes:
  the same `run` with the smoke `env`, bounded by `max_minutes`. The smoke must be able to run
  in CI on a fixture where the job's inputs allow it.
- **Outputs come home by the asset rules**: pulled per `done` part, sha256-checked, written to
  their `home` on the archive with a manifest, then the target's copy is cleaned by retention.
- **Checkpoint is required** (owner, 2026-11-08: "We must save output as we go along. Losing
  two hours of output is a big waste"; the block-type LiLT run lost 960,128 of 985,246 cards at
  its time bound because it wrote only at the end). A long job writes whole, atomic parts as it
  goes (temp folder, receipt last, rename), each pulled as it lands. A rerun reuses whole parts
  made under the same inputs key and refuses parts made under others; the finish merges them and
  raises on a gap. A job without a checkpoint declares why: `short: <why>` (at most 30 min) or
  `end-only: <why, the ticket>` (runs with an off-policy warning). Anything else is refused.
  `--resume` continues a killed or timed-out job over its parts (the host may also requeue a
  job after a reboot, from scratch, so the skip matters there too). Built in phase 1:
  football-scans `tools/rented-gpu/job_spec.py`; reference part writer:
  `block_type_model/lilt_gpu/shards.py`.
- **Resumable by receipt**: a job that is killed and rerun skips what has a receipt (Marker
  parity and embeddings already do this). Leaving the command never stops the job; rerunning
  reattaches.
- **No long transactions on a shared store.** A reader or writer of a hot SQLite store opens a
  transaction per item (a source, a page), never one for the whole run. One long read pins the
  WAL: no checkpoint gets past it, and the WAL grows by every write meanwhile (2026-11-08: a
  scratch reader held one for about 2 h and the WAL reached 22.6 GB, under the disk floor). The
  store warns when its WAL passes 4 GiB (`block_store.db.wal_alarm`), and a snapshot is cut
  right after a checkpoint, never over a big WAL. Jobs that need the whole store at once read a
  snapshot instead.
- **Inputs as built in phase 1:** `"assets": {"<name>": "<version>"}` gives `$ASSET_<NAME>`;
  the runner refuses a job whose replica is not verified on the target, and mounts the asset
  home read-only in containers. The phase-1 names: `corpus`, `keyed-pages`, `block-store`.
- **`why` is required off the Mac.** It is today's `authorization` string: the owner's go,
  quoted with a date. Pods also need the owner's go per run (the stop list).

## Mapping: keep and replace

### `gpu_host.py` (both copies)

| Keep | Replace |
| --- | --- |
| Upload with sha256 parts, skip identical uploads | `uploads` of assets (corpus, weights, `${INPUTS}` holding store exports) become `inputs` resolved on the target |
| `sbatch` driver: setup once (`SETUP_OK`), run, bounded by `max_hours`, `run.log` | The `/workspace` path rewrite: replaced by `$JOB_DIR`, `$SHARED`, `$ASSET_*` |
| Container build once per Containerfile digest (`localhost/<repo>-<name>:<sha12>`) | Hand-pinned wheel lists in setup scripts: the package lock |
| Pull each `DONE` part as it appears; per-item receipts (`page_marker`) | `download_to` (a Mac path, usually `.local/work/...`): `outputs.home` on the archive |
| Detach and reattach; `--rerun` sets outputs aside | Two diverging copies (tecmo, football-scans): one package |
| `status`, `stop`, `clean` | `--nice` (a no-op on this host; yield by not queueing, as `marker_queue.py` does) |
| `hosts.json` | Folded into `vibes.json` `environments.worker:<name>` (host, root, path, gpu, ram), one home |

### `marker_queue.py`

Keep its policy (submit-on-idle, short chunks, receipts, STOP file). Replace the Mac `nohup`
loop with a host-side resubmitting Slurm job, so the queue lives where the work is (owner
decision 5).

### rig-core (vibes-model)

Keep `Command.where` and `guard` as the decision of *whether* a verb runs in a class. Replace
`queue:<class>` exiting 1 with a call to the scheduler that writes the job spec and submits it.
The model package supplies the spec (the `model-package` skill already says the trainer's GPU run
is "a job spec holding no model logic"); `lineage` READS and WRITES become the job's `inputs`
and `outputs.home`, so one declaration feeds both.

### vibes-config

Keep the classes, `EnvPlan`, `guard`, detection and `disabled`. Add to `vibes.json`:
- `environments.worker:<name>`: `root`, `path`, `ramGiB`, `cpus`, `diskFreeGiB` (what
  `hosts.json` holds today);
- `environments.local`: already has `memoryGiB`, `reserveGiB`, `diskFreeGiB`; add
  `heavySlots` (2) and `heavyGiB` (2);
- `assets`: the asset registry ([assets.md](assets.md)): name, owner repo, home, manifest,
  replicas per target.
