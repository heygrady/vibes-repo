# The job spec

A job is a JSON file. The fields below are what the launcher reads; everything else is the repo's.
`${KEY}` and `${KEY:-default}` are substituted from `--set KEY=VALUE` (literal text, never shell
evaluation). An unset required `${KEY}` (no `--set`, no `:-default`) anywhere in the job (env, args,
command, paths, any field) is refused before anything is uploaded or submitted, naming the variable
and the spec; an optional value takes `${KEY:-}` (empty) or `${KEY:-x}`. No field is exempt, so a
shell variable belongs in the staged scripts, not the spec. In `host`, `plan` and `max_hours` a value that resolves to a
number is a number (`"mem_gb": "${MEM_GB:-32}"`), so one job file can size each launch and the
headroom check still reads it.

| Field | Meaning |
| --- | --- |
| `name` | the run's name: its folder is `<root>/runs/<name>`, its state `host-<host>-<name>.json` |
| `authorization` | the owner's go, quoted with a date; one starting with `HELD` is refused until edited |
| `max_hours` | the bound on the run (default 12); Slurm's `--time` is this plus 15 minutes |
| `env` | exported for setup and run |
| `uploads[]` | `{paths, dest, root?, workspace?, exclude?, optional?, verify?, chunk_mb?, streams?}` ([transfer.py](../src/vibes_scheduler/transfer.py)); `workspace` below |
| `setup_script`, `run_script` | repo-relative; rewritten and staged as `setup.sh`, `run.sh` |
| `outputs_dir` | on the host; folders holding `done_marker` (default `DONE`) are pulled |
| `download_to` | where outputs land, under the repo root (an absolute path is a warning, or a refusal under `relativeDownloads`) |
| `page_marker`, `page_depth`, `page_pull_seconds` | finished parts pulled as they appear |
| `stall_minutes` | `run.log` quiet this long makes the health line a warning (default 30) |
| `host` | `{gpus, cpus, mem_gb, container, time_minutes, nice}`; defaults 1 GPU, 8 CPUs, 32 GB, no container |
| `assets` | `{"<name>": "<version>"}`: replicas the job reads; each becomes `$ASSET_<NAME>`; refused unless verified |
| `environment` | `{"private_git": true, "max_minutes": 60}`: build setup with the forwarded agent ([environment.md](environment.md)) |
| `checkpoint` | `short: <why>` or `end-only: <why, ticket>` when there is no `page_marker` |
| `outputs` | folder names under `outputs_dir` that are declared results: a finished job's `pull` fetches each, sha-verified, marker or not, and a missing one is a loud failure |
| `outputs_elsewhere` | a reason (where the outputs go and who pulls them, e.g. a queue chunk writing to a shared folder): the run folder holds only logs, so a finished run is removable after the age; an empty or absent `outputs_dir` says the same. Staged as the run's `OUTPUTS` file |
| `requires` | host paths checked after the uploads and before the submit (`$ASSET_<NAME>` expands); every missing one is named at once |
| `plan` | `{memory_gib, memory_driver, disk_gib, tight?}`: the resource plan fields below |

## Uploading the uv workspace: `workspace`

An upload entry may name the uv packages the job needs instead of listing their folders:

```json
{"dest": "/workspace/job/repo", "workspace": ["my-job-package"], "paths": ["tools/run_batch.py"]}
```

Before (every member folder by hand; a new or renamed member breaks every spec):

```json
{"dest": "/workspace/job/repo", "paths": ["pyproject.toml", "uv.lock",
  "packages/a/pyproject.toml", "packages/a/src", "packages/b/pyproject.toml", "packages/b/src",
  "tools/job/pyproject.toml", "tools/job/src", "tools/run_batch.py"]}
```

The scheduler reads what uv reads: the root `[tool.uv.workspace]` members (globs and `exclude`) and
the `uv.lock` dependency edges (dependencies, optional and dev, every extra). The entry uploads the
root `pyproject.toml` and `uv.lock`, every member's `pyproject.toml` (uv opens them all), and `src`,
`README.md` and `resources` of each member in the closure of the named packages. `paths` stays the
extras; `exclude` defaults to `__pycache__`, `*.pyc`, `.DS_Store`, `node_modules`. Names are the
packages' uv names (as in `uv sync --package`), spelled any way uv normalises. A name that is not a
member is refused before anything is sent. Entries without `workspace` are untouched.

A runtime folder that is not a uv member yet goes in an optional file named by `workspaceData` in
`scheduler.json`: `{"data": {"<uv package>": ["<repo path>"]}}`; its paths ride along when the
package is in the closure (a path missing from the checkout is skipped). Delete a row when the
folder becomes a member.

`vibes-scheduler doctor JOB.json...` reads specs raw and fails (exit 1) a hand list that lacks
closure paths of the packages its `setup_script` and `run_script` sync (`--package X`), or a
`workspace` naming a non-member; an extra absent from the checkout (runtime inputs under `.local/`)
is a warning; `${VAR}` paths are skipped.

## The owner's rules it enforces

- **Save output as you go** (owner 2026-11-08: "Losing two hours of output is a big waste").
  A job has `page_marker`, or declares `checkpoint: short: <why>` (a quick job: a rerun loses
  little), or `checkpoint: end-only: <why and the ticket>` (runs with an off-policy warning).
- **Generous bounds** (owner 2026-11-29: "Never kill a job just because it passes some arbitrary
  time limit that was too short"). `max_hours` is a runaway backstop, not a schedule: at least 3x
  the expected time and never under 2 h. Courtesy to other users of the host is shape: a job
  with natural phases saves each one so the queue can interleave; a long job with no natural
  breaks just runs.
  `"self_resumes": true` (or a reason) says the job writes its own finished shards and its run
  script skips them on a rerun: it counts as saving as it goes. Anything else is refused, naming
  these. `--resume` continues a killed job over its finished parts (`page_marker`, `short:` or
  `self_resumes`): it clears `DONE`, leaves `outputs_dir` and the pull record where they are, and
  is refused for a job that writes none; the host may requeue a running job after a
  reboot, so the run script must skip finished parts.
- **Ghost jobs are flagged, never cancelled.** A job Slurm lists RUNNING that started before the
  host's last boot (`btime` in `/proc/stat`) cannot have a live process (2026-11-27: Slurm kept
  one RUNNING 50+ min after a WSL restart). `status` prints `GHOST: Slurm job N (name) ...` and
  `follow` says it once per run, both naming `stop` then `run --resume`; the owner or agent
  decides, the launcher only reads.
- **Resource plan before any job.** The plan's fields are `host.mem_gb`, `host.cpus`, `host.gpus`,
  `max_hours`, `plan.memory_gib` with `plan.memory_driver` (the memory peak and what drives it)
  and `plan.disk_gib`. The machine is the host. Missing fields are a warning on every run; a repo
  that sets `requirePlan` refuses instead.
- **Headroom.** `host.mem_gb` is at least 1.25x `plan.memory_gib` (`spec.HEADROOM`), or the job
  is refused: a job a little over its peak hours in is killed at its memory limit and loses its
  unsaved work. `"plan": {"tight": "<why>"}` runs a tighter request with a warning.
- **The GPU host cannot be crashed by a job** (the RTX 5090 under WSL GPU-PV, 2026-12-10: 15 host
  crashes from Nov 5; zelda-characters `.devnotes/primers/5090-wsl-cuda-jobs.md`). Every job is
  submitted with `--no-requeue`, and the driver refuses a run Slurm restarted anyway
  (`SLURM_RESTART_COUNT`, exit 3): Dec 8 a job that crashed the host ran again after each reboot,
  five times. The driver raises the open-file limit to the hard limit (CUDA under WSL holds
  descriptors; jobs inherited 1,024) and logs the card every 5 s to `gpu.csv` in the run folder,
  printing `gpu peak N MiB` at the end. A GPU job states its card peak in `plan.vram_gib`,
  measured from that log: missing is a warning, over `spec.VRAM_CEILING_GIB` (28 of 32) is refused,
  since Windows pages the overflow through the host instead of failing. `expandable_segments:True`
  in a job's env or its setup or run script is refused (broken under WSL: the same job failed with
  it and completed without). `doctor` reports the same findings. Python that may overshoot (a
  batch-size sweep) caps itself with `torch.cuda.set_per_process_memory_fraction(28 / 32)`.
- **A failed run says so.** The batch script exits with the run script's code, so Slurm records
  FAILED (not COMPLETED), `DONE` holds the code, and `run`, `pull` and `status` print
  `FAILED: <name> exited with code N` or `FAILED exit N` and `pull` exits 1.
- **Threads are capped per worker.** `OMP_NUM_THREADS`, `MKL_NUM_THREADS`, `OPENBLAS_NUM_THREADS`,
  `NUMEXPR_NUM_THREADS` and `VECLIB_MAXIMUM_THREADS` are set to `cpus // workers` (`host.workers`,
  else the job's `WORKERS` env, else 1; at least 1). The job's own `env` wins, on purpose.
- **Inputs are checked before the submit.** Every declared upload path must exist locally before
  anything is sent, and every `requires` path must exist on the host after the uploads. A dry run
  that imports the job's entry module on the host is not built: it needs the built environment,
  so it is a Slurm job of its own, not a small check.
- **Inputs are named assets at a version, verified on the host** (the `assets` field), never an
  upload of an archive.
- **Booking lines.** Heavy work (about 2 GiB or more at peak, or any GPU run) is booked in the
  shared ledger before it starts; `booking` formats and reads the lines.
- **No machine paths in job files.** `download_to` is repo-relative; a repo may refuse otherwise.
- **The owner's go.** `authorization` carries it; `HELD` drafts never run.

The pod-era fields (`gpu`, `max_cost_usd`, `fallback_gpus`, `registry`, `min_vcpu`) are ignored:
RunPod is disabled and its launcher is not part of this package.
