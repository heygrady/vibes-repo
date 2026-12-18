# vibes-scheduler: what it owns

The question every caller asks: **"run this job file on that host, with the owner's rules
enforced, and bring its outputs home verified."** Not: which machine to pick (the owner or the
agent picks), what a job computes (the repo's scripts), or where an asset's record lives (the
repo's storage policy).

It is the machinery of project 05 (`.devnotes/projects/05-vibes-scheduler`), extracted from the
two launchers football-scans and tecmo-super-bowl grew. The launcher is for a **worker host**: a
machine reached over ssh that queues jobs through Slurm. Stdlib only; no ML dependency.

## The parts

| Module | Owns | Doc |
| --- | --- | --- |
| `repo` | `Repo`: root, hosts file, asset registry, state folder, policies, from `scheduler.json` | [adopting.md](adopting.md) |
| `spec` | the job-file rules: checkpoint, held, resource plan, assets as env | [spec.md](spec.md) |
| `host`, `commands` | one job on one host: preflight, stage, submit, follow, pull, stop, clean | below |
| `driver` | the batch script, the Slurm request, the pod-to-host path rewrite | below |
| `watch` | job health: the sampler around the run, the plan step, job-doctor at pull and status | [spec.md](spec.md#job-health-sampling-judging-the-plan-step) |
| `trust` | the proving ladder: run modes' trust key, `job-trust.json`, the full-run gate, burn-in envelopes | [spec.md](spec.md#the-trust-ladder-smoke-burn-in-full) |
| `serve` | server jobs: the `serve` field, the wrapper that health-checks, probes and stops a server, the clean stop | [spec.md](spec.md#server-jobs-on-the-ladder) |
| `environment` | the environment-build step with private git dependencies | [environment.md](environment.md) |
| `transfer`, `pull` | uploads (tar and sha256-checked parts) and verified pulls | below |
| `assets` | manifests, replica push, host-side verify, status | [assets.md](assets.md) |
| `booking` | the shared-resource ledger lines | below |
| `ssh` | `Remote` (the only place ssh is spawned), `LocalShell` for tests, `Session` state | below |
| `colab` | Google Colab backend (`"kind": "colab"` in `hosts.json`): `ColabRemote` over `colab ssh --proxy-mode`, detached `PID` launch, session provisioning with fallback GPUs, auto-stop on finish | below |

## How a run goes

`vibes-scheduler run JOB.json` checks the host answers, reattaches when the job is already queued
or running, pulls only when it has finished (`--resume` continues a checkpointed or self-resuming job over its
finished parts, `--rerun` sets the outputs aside and starts again), and otherwise:

1. **Preflight** (`host.preflight`): not held, checkpoint declared, resource plan stated, every
   named asset verified on the host; then the trust gate (`trust.gate`): a full run needs a green
   smoke and burn-in for its spec, or `--skip-ladder "<reason>"`. Refusals happen before anything
   is sent. `--mode smoke|burnin` runs a ladder stage as its own run (`<name>-smoke`).
2. **Upload** (`workspace.expand_upload` turns a `workspace` entry into `paths`; `transfer.upload`): tar for small files, parallel sha256-checked parts for files of
   `chunk_mb` (default 256) or more; a rerun of the same files is skipped.
3. **Submit** (`host.submit`): `job.env`, `setup.sh`, `run.sh` (paths rewritten), the driver, then
   `sbatch`. A job with `environment.private_git` first builds its environment as its own Slurm
   job (`environment.md`).
4. **Follow** (`commands.follow`): tails `run.log`, pulls finished parts as they land, waits out
   network loss. Leaving never stops the job; rerun the same command to reattach. A job fails
   as gone only when it has really left the queue: a failed queue read (`slurm_state` is `None`)
   is retried, and a job `squeue` stops listing is checked against Slurm accounting
   (`slurm_ended`, `sacct`). Accounting saying active keeps it followed; with no answer, it is
   gone after `GONE_POLLS` (3) unlisted polls in a row. While the job runs, a `health:` line
   (`host.health`, from the job's cgroup: memory, peak, limit, swap, and how long `run.log` has
   been quiet) comes `HEALTH_FIRST_S` (2 min) after it starts and every `HEALTH_S` (10 min);
   memory at 90% of its limit, swap in use, or `run.log` quiet for `stall_minutes` (default 30)
   makes it a `WARNING:` line. A warning never stops the job: it says to look now, so a job
   thrashing in swap shows within minutes instead of at its time bound. `run`, `stop` and `clean` refuse to act on
   an unreadable queue rather than read it as empty.
5. **Pull** (`pull`): every file is checked against the sha256 the host computed; a folder is
   placed by rename, and a pull never deletes what it did not bring: a local folder holding files
   the pulled copy lacks is kept beside it as `<name>.before-pull-<stamp>` with a warning
   (2026-12-17: a gap-fill run pulled into a product folder and the replace deleted ~12,000
   earlier pages), so `download_to` belongs in scratch, never over a product; plain files at the top of `outputs_dir` come too; the pull folder is tagged
   with an `asset.json` lease when the repo declares a `pullRecord`. The state file
   (`host-<host>-<name>.json`) is keyed by job name, so a fresh submit (not `--resume`, which keeps
   its outputs) clears its `pulled_pages` and `synced` first: a smoke run of the same name, or a
   host folder cleared by hand, never hides the new run's pages. A finished page folder on the
   host with no copy under `download_to` at the end is said out loud and the run is not a success.
   Before the pull, `host-core job-doctor` judges the run's telemetry on the host and its report
   (`telemetry/job-doctor.txt`) comes home with the outputs; the verdict is printed, never fatal.
   The run's exit and verdict are then recorded in `job-trust.json` under its spec's trust key
   (a burn-in's envelope kept), and the key's level is said.

Details that matter, each with a test:

- **Path rewrite.** Job files are written for a pod: `/workspace/job` becomes
  `<root>/runs/<name>` and the rest of `/workspace` becomes `<root>/shared` (venvs, weights and
  the uv cache survive jobs), in the job, in both scripts and in every uploaded `*.sh`.
- **The driver** (`driver.driver`) runs setup when `SETUP_OK` does not hold the current
  `SETUP_KEY` (a hash of `setup.sh` and the uploaded `uv.lock`, `pyproject.toml`, `package.json`,
  `yarn.lock` and `requirements*.txt`, so a `--rerun` with new dependencies installs them; no
  hash fails the run loudly; every time in a container), then
  the run bounded by `max_hours` with `timeout --kill-after=5m`, and always writes `DONE` holding
  the exit code. Slurm's `--time` is 15 minutes past the bound, so `DONE` is always written.
  The run is sampled by `host-core sample` into `<outputs_dir>/telemetry` (the host entry's
  `host_core`; unsampled with one line when there is none), and a `plan_command` runs between
  setup and the run ([spec.md](spec.md#job-health-sampling-judging-the-plan-step)).
- **Containers.** `host.container` is false (host venv), true (the job's `image`), an image name,
  or `{"build": "<Containerfile>"}`: built once on the host, tagged by the file's content. The
  container is named `job-<slurm id>` and the driver removes it itself, after the run and on
  TERM, because Slurm kills conmon with the job and podman's own cleanup never runs; it first
  removes any container podman calls running whose conmon is gone.
- **Cooperative yield** (`yield` in `scheduler.json`): submitting a job that is not a background
  chunk touches a signal file in the chunks' shared folder while a chunk runs, so it steps aside.
- **Pulls.** `pull_pages` (finished parts holding `page_marker`, `page_depth` levels down),
  `sync_outputs` (every folder holding `done_marker`, default `DONE`; the final pass takes every
  folder, since a missing marker must never cost finished work), `pull_dir` (manifest checked, the
  temporary folder sits beside the destination so a download bound for another volume never lands
  on the internal disk), `pull_top_files`.

## Google Colab hosts (`"kind": "colab"`)

A host entry in `hosts.json` with `"kind": "colab"` runs the same job specs on Google Colab via
`google-colab-cli` (`colab`). No `ssh` field is needed; `ColabRemote` uses OpenSSH
`ProxyCommand="colab ssh --proxy-mode -s <session>"` (including `-A` agent forwarding for
`environment.private_git`). Fields: `gpu` (`T4`, `L4`, `A100`, `G4`, `H100`), optional `tpu`,
`high_mem`, `fallback_gpus`, `provision_timeout_s` (default 90), `auto_stop` (default `true`:
terminates the VM once `pull_all` completes so idle Compute Units are never burned), and optional
`root` (default `/content/gpu-jobs`) and `assets_home`. Because Colab has no Slurm, `driver.sh`
runs detached (`PID` file), state polls `kill -0`, and `status` reads `colab usage` and
`colab sessions` without allocating a VM.

## Booking lines

`booking.busy_line`, `free_line` and `busy_from_job` write the ledger forms
`- <who>: heavy busy (HH:MM, about N min, ~X GiB peak, GPU|CPU): <what>.` and
`- <who>: heavy free (<when>, <what happened>).`; `open_busy(log_text)` reads who still holds a
heavy slot. The package formats and reads; it never writes a repo's log.

## Testing

All tests run with no network, ssh, Slurm or GPU. `conftest.py` builds a fake host on disk: stub
`sbatch` (runs the batch script at once), `squeue`, `timeout`, `df`, `nvidia-smi`, and `LocalShell`
runs the launcher's ssh commands in a local bash. Each test file's docstring states its design
goal. Nothing here trains, walks an archive or touches a real host.

## Retention (`clean --older-than`)

The age rule is the spec the retention tests check (`tests/test_retention.py`):

- A run past the age is deleted whether pulled or not; each deletion is logged with its reason
  ("pulled" or "no pull proof (age rule)"). `--keep-unproven` keeps the older proof rule: only
  finished runs proven pulled go, the rest are listed.
- An unfinished run (no `DONE`) goes too, once nothing in its folder has changed for the age,
  unless Slurm still lists its `SLURM_JOB` or its `PID` file names a live process; an unreadable
  queue deletes nothing.
- A run something links into is kept: before deleting, the pass looks for symlinks under the host
  root whose target is the run or inside it (absolute targets; relative links are not resolved)
  and reports "a product lives in this run: move it to its record or an asset, then repoint".
- After a pass, broken links under the host root are a warning list (uv cache git checkouts
  excluded).
- After every job the pull step runs the same pass for the repo on that host with the host's
  `retention` age (`hosts.json`, default `7d`); a failure is said, never raised. Colab hosts skip it.
