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
| `host` | `{tier?, cpus, mem_gb, system?, container, time_minutes, nice, gpus?, gpu?, gpu_gib?, endpoint?}`; defaults 1 GPU (none with `tier: cpu`), 8 CPUs, 32 GB, no container; what it needs of a machine is [below](#where-a-job-fits) |
| `not_on` | `{"<host or kind>": "<reason>"}`: hosts the job must not run on, for a limit no number expresses |
| `assets` | `{"<name>": "<version>"}`: replicas the job reads; each becomes `$ASSET_<NAME>`; refused unless verified |
| `environment` | `{"recipe": "<name>", "inputs": [...], "packages": [...]}`: the environment from the host's store, keyed and shared ([scheduler.md](scheduler.md#environments)); `packages` (with or without a recipe) are private packages from the repo's `uv.lock`, shipped as locked wheels ([scheduler.md](scheduler.md#private-packages)); deprecated: `{"private_git": true, "max_minutes": 60}`, build setup with the forwarded agent ([environment.md](environment.md)) |
| `checkpoint` | `short: <why>` or `end-only: <why, ticket>` when there is no `page_marker` |
| `outputs` | folder names under `outputs_dir` that are declared results: a finished job's `pull` fetches each, sha-verified, marker or not, and a missing one is a loud failure |
| `outputs_elsewhere` | a reason (where the outputs go and who pulls them, e.g. a queue chunk writing to a shared folder): the run folder holds only logs, so a finished run is removable after the age; an empty or absent `outputs_dir` says the same. Staged as the run's `OUTPUTS` file |
| `requires` | host paths checked after the uploads and before the submit (`$ASSET_<NAME>` expands); every missing one is named at once |
| `plan` | `{memory_gib, memory_driver, disk_gib, tight?}`: the resource plan fields below |
| `telemetry` | absent (or true): the run is sampled by `host-core sample`; `false` with `telemetry_reason`; `"self"`: the run script samples itself ([job health](#job-health-sampling-judging-the-plan-step)) |
| `telemetry_reason` | why a `telemetry: false` run is not sampled (required with it; printed in `run.log`) |
| `modes` | `{"smoke": {...}, "burnin": {...}, "full": {...}}`: spec fields merged over the spec for `run --mode` ([the trust ladder](#the-trust-ladder-smoke-burn-in-full)) |
| `ladder` | absent: the job climbs the trust ladder; `false` (with `ladder_reason`): a utility job outside it (a code snapshot, a sync), whose smoke would be the run itself; full runs go untrusted and say so |
| `code_version` | a manual switch in the trust key: bump it when a change can move what the job uses on the host; script edits alone keep the key |
| `steps` | `[{"name", "kind": "gpu"\|"cpu"}]`: the steps the job marks with `host_core.mark_step`; part of the trust key, and what `doctor` checks the scripts against |
| `trust_env` | env names beyond the built-in resource-shaping ones that the trust key covers |
| `drive_reason` | why a job without `drive` sends its results through the launching machine although its host reaches Drive. Without it every such run warns, and a repo with `requireDrive` refuses it |
| `keep_trial_weights` | absent: a smoke or burn-in's model weights (`.safetensors`, `.pt`, `.pth`, `.ckpt` and `pytorch_model*.bin` over 1 MB) are deleted on the host before the pull, or before they are filed on Drive, when `outputs_dir` is in the run's own folder; metrics, logs and telemetry are kept. `true` keeps and pulls them |
| `drive` | `{reads, writes, run?, as?, brings?, pack?}`: the job fetches its inputs from Google Drive and files its own results there; the Mac pulls records only ([drive-jobs.md](drive-jobs.md)) |
| `serve` | `{health_url, probe, ready_minutes?}`: a server job, whose run script serves until stopped ([server jobs](#server-jobs-on-the-ladder)) |
| `plan_command` | a shell command run before `run.sh`; its stdout is kept as `<outputs_dir>/plan/plan.txt`; the line `[plan] nothing to run` ends the job ok without `run.sh` |

## Where a job fits

How to write and move a job, and the ladder of tiers: [portable-jobs.md](portable-jobs.md).

`run` compares the job with the host's entry in `hosts.json` before anything is sent (on Colab and
RunPod, before a machine is started) and refuses naming every gap and the hosts that do fit.
`vibes-scheduler where JOB.json [--mode M] [--set K=V] [--json]` prints one table: every host, its tier,
whether the job fits, and why. `?` is a job that needs [data another job
left](portable-jobs.md#data-another-job-left), which `run` does not refuse. It makes no connection and exits
1 when no host is a `yes`. The code is `matching.py`, `tiers.py`, `leftovers.py` and `where.py`.

| The job says | Refused when the host |
| --- | --- |
| `host.tier`: `cpu`, `gpu`, `l4`, `3090`, `5090` or `h100`, the smallest card that will do | has a lower tier. With no tier declared, its accelerator and `gpu_gib` are held against the rung |
| `host.gpu`: `none`, `any` (CUDA or MPS) or `cuda`. Absent: what the tier says; with no tier, `cuda` for a job with `gpus`, else `none` | has no such accelerator |
| `host.gpu_gib`: GPU memory it needs | has less |
| `host.endpoint`: a model server by name | declares `endpoints` without it |
| `host.container` | runs no containers ([`host.system`](#system-packages) asks for packages on any host) |
| `host.mem_gb`, `host.cpus` | is a Slurm host with less |
| `plan.memory_gib` | is a Colab, ssh or local host with less RAM. Nothing enforces `mem_gb` there, so a larger request is only a note |
| `drive`, or `queue` paths on Drive | has no Drive login or mount, or its login cannot reach the repo's folder ([`drive_root`](scheduler.md#where-the-drive-login-starts-drive_root)) |
| `max_hours` (plus half an hour), `plan.disk_gib` | is a RunPod host with a shorter rental or a smaller disk |
| `not_on` | is named, or its kind is |

**`tier` wins over `gpu` and `gpus`, and never in silence:** with a tier both may be left out, saying the
same is fine, and a contradiction is refused (`gpu: cuda` beside `tier: gpu` narrows it). A spec with no
tier behaves as before tiers existed. `tier` only matches, so it is not part of the trust key.

A fact the host entry does not declare is **unknown**: it is shown and never refuses. Free disk is
still read on the host when the run starts. Host facts and their defaults:
[scheduler.md](scheduler.md#host-facts).

### System packages

`"system": ["poppler-utils", "libgomp1"]` in `host` names the Debian packages a job needs beside its Python
environment. It replaces a `container` that only installed packages; both in one job are refused, and so is
anything that is not a plain Debian package name. `ca-certificates` and uv 0.13.7 always come along. The code
is `system.py` (the list) and `system_host.py` (a machine).

| Host | What happens |
| --- | --- |
| runs containers (the 5090) | an image from `ubuntu:24.04` and the list, built once, tagged by its content, and run and mounted as a `container.build` is |
| Debian, the login is root (Colab, RunPod, an ssh machine) | before the uploads, `apt-get` installs what is missing, and uv only where there is none |
| Debian, not root; or not Debian | checked: the run is refused, naming what is missing |
| `local` (a Mac) | nothing is installed: a known package that is missing refuses the run with the `brew` command, an unknown name is a warning |

The list is part of the trust key, so replacing `container` with it is a new key; a job that keeps its
`container` keeps its key.

**What the job can read**, on every host and inside containers. A value nobody knows is not set, and
the job's own `env` wins.

| Variable | Value |
| --- | --- |
| `JOB_DIR`, `JOB_OUT_DIR` | the run folder, and `outputs_dir` |
| `SCRATCH` | a folder in the run folder that is never pulled and goes with the run |
| `JOB_DEVICE` | `cuda`, `mps` or `cpu` |
| `JOB_GPU_GIB` | the card's memory, from the host entry; not what is free |
| `JOB_CPUS`, `JOB_MEM_GB` | the request, or what the host has when that is less |
| `JOB_ENDPOINT` | the URL of `host.endpoint` on this host. `127.0.0.1` in a container is the container itself |
| `JOB_PYTHON` | the recipe environment's Python, in the run step |
| `JOB_LIB` | shell helpers to source: `part_done`, `part_open`, `part_close` ([drive-jobs.md](drive-jobs.md#what-the-jobs-script-does)) |

## Server jobs on the ladder

A job whose run script starts a server that stays up until it is stopped (a model server for a
session) declares `serve` (owner, tecmo, 2026-12-14: "go with option 2, build the server job
kind"):

```json
"serve": {"health_url": "http://127.0.0.1:$PORT/health", "probe": "bash probe.sh", "ready_minutes": 20}
```

The launcher stages the job's run script as `server.sh` and runs a wrapper as `run.sh` under the
driver's usual bound and sampler (`serve.py`). The wrapper starts the server and checks
`health_url` with `curl` every 5 seconds for `ready_minutes` (default 20); the URL and the probe
are expanded in the job's environment. Then, by mode:

- **smoke:** runs `probe` (a shell command, in the run folder) against the healthy server, stops
  the server, and exits with the probe's code. No `modes.smoke` is needed.
- **burnin, full:** serves until `stop`, exiting 0, or until the run's bound, which is a clean end
  for a server as for a burn-in. A full run ended either way is recorded green or red on the
  ladder like any other, so a server job can reach `trusted`.
- **failures:** a server that never answers its health check, or exits on its own, fails the run.

`stop` on a running server job writes `SERVE_STOP` in the run folder, waits up to 3 minutes for
`DONE`, then pulls, so the run's exit and verdict land in `job-trust.json`. A server that does not
end in time is cancelled (`scancel`) and said so; a queued one is cancelled at once. The wrapper
writes `SERVE_HEALTHY` once the server answered. A server's stop signal reaches it as `TERM`,
then `KILL` after 60 seconds.

## Job health: sampling, judging, the plan step

Policy: vibes-repo `skills/work-loop/references/job-health.md`. Every run is watched unless its
spec says why not.

- **Sampled by default.** The driver runs `run.sh` as `host-core sample --out
  <outputs_dir>/telemetry -- timeout ... bash run.sh`: the sampler is outside the time bound, so
  a run killed at `max_hours` still gets its last row. `host-core` is the executable the host
  entry names (`host_core` in hosts.json, [adopting.md](adopting.md)), not the job's venv. The
  sampler sets `HOST_CORE_PROGRESS` to `telemetry/progress.json`, so the job's
  `host_core.Progress` lands beside the telemetry. In a container the sampler wraps `podman run`
  on the host side (it then covers setup and the plan too) and `-e HOST_CORE_PROGRESS` passes the
  progress path in (`<root>` is mounted at the same path). The folder sits in the outputs, so the
  final pull brings it home; a job with no `outputs_dir` keeps it in the run folder (judged, not
  pulled). A host entry with no `host_core`, or a host where that path is missing, runs the job
  unsampled with one `[driver] telemetry off: ...` line: telemetry never fails a job.
- **`"telemetry": false`** needs `"telemetry_reason"` (refused otherwise), printed in `run.log`.
  **`"telemetry": "self"`**: the run script samples itself (no nesting); it should write
  `<outputs_dir>/telemetry/telemetry.jsonl` so pull and status can judge it.
- **Judged at pull.** `pull` (and the end of `run`) runs `host-core job-doctor` on the host over
  `telemetry/telemetry.jsonl` and keeps the report as `telemetry/job-doctor.txt` beside it before
  the outputs are pulled, so both come home. The verdict line (`status: green|yellow|red ...`)
  and any findings with their recovery are printed; a red verdict does not change the exit code.
  No telemetry, no `host_core`, or no host-core on the host: said in one line, never a failure.
  On the host because host-core is there whenever the run was sampled; the Mac may not have it.
- **Judged by step** (host-core >= 0.10). A multi-step job marks its steps with
  `host_core.mark_step(name, kind)` (`kind` `gpu` or `cpu`, declared by the job); the sampler sets
  `HOST_CORE_STEPS` to `telemetry/steps.jsonl`, and a self-sampling run script that wants marks
  sets it there itself. `host-core job-doctor` judges by that file when it is beside the
  telemetry: GPU findings only within GPU steps, memory creep only within one step, each finding
  naming its step (host-core's docs, step-aware judging). A full run that resumes after recorded
  steps marks and samples only the steps it runs, so it is judged on its remaining steps.
- **`status`** judges each running run whose `TELEMETRY` pointer (staged in the run folder)
  names a folder holding `telemetry.jsonl`: `name: slurm N; job-doctor: status: ...`, or
  `no telemetry`.
- **The plan step** (`plan_command`; `plan` is the resource plan). The command runs on the host
  in the run folder with the job env, after setup and before `run.sh`, bounded like the run and
  not sampled (it reads digests; the telemetry is the work's own). Its stdout is kept as
  `<outputs_dir>/plan/plan.txt` and echoed to `run.log`. A non-zero exit fails the job without
  the run. **The sentinel:** a line exactly `[plan] nothing to run` (`watch.PLAN_SENTINEL`) in its
  stdout ends the job ok (`DONE` 0) without `run.sh`; the pull counts it as a result, so the
  "no folder held a done marker" check does not fail it.

## The trust ladder: smoke, burn-in, full

Policy: the job-health reference's four stages and trust levels. A spec earns a full run by a
green smoke and a green burn-in; `vibes-scheduler trust JOB.json` prints where it stands.

- **Modes.** `run --mode smoke|burnin|full` (default `full`; `pull`, `stop`, `clean` take it
  too). `modes.<mode>` is merged over the spec: a dict field (`env`, `host`, `plan`) key by key,
  anything else replaced; `name` and `modes` cannot be set. A smoke or burn-in is its own run:
  `<name>-smoke` / `<name>-burnin`, and `download_to` gets the same suffix unless the mode sets
  its own. A smoke run needs `modes.smoke` (how it runs a 5-10% sample: env or args), else it is
  refused. `$JOB_MODE` tells the script which mode it is in, and `doctor` names a smoke that only changes the time. A server job's smoke is its health check and probe ([server jobs](#server-jobs-on-the-ladder)). A burn-in with no `max_hours` of its own is time-boxed at 10 minutes, and its bound
  ending the run (`timeout`'s 124, or 137 after `--kill-after`) is a clean finish (`DONE` 0); its
  result is its telemetry, so the "no folder held a done marker" check skips it. The mode is
  staged as the run folder's `MODE` and shown by `status` (`name: slurm N (burnin); ...`).

  ```json
  "modes": {"smoke": {"env": {"SAMPLE_FRACTION": "0.05"}, "max_hours": 2},
            "burnin": {"max_hours": 0.15}}
  ```

- **Where trust lives.** `job-trust.json` in the repo's state folder (`scheduler.json` `state`,
  default `.local/scheduler`), beside the `host-<host>-<name>.json` run records: local and
  gitignored like them. Kept under the **trust key**: a digest of what shapes the job's resources
  (tecmo owner, 2026-12-17: "a check that crudely checks for file modification is not ideal"):
  `name`, `host`, `assets`, `steps`, `serve`, `ladder`, `telemetry`, the numbers of `plan`
  (`memory_gib`, `tight`; not `disk_gib`), the `env` entries whose names say model, workers, batch,
  size, sources, memory or GPU (and any name the spec lists in `trust_env`), the same projection
  of each mode, and `code_version` when declared. **Scripts, paths, prose, ordinary env values
  and `max_hours` keep the key and its baselines.** `code_version` (a date) is the manual
  switch: bump it when a change can move what the job uses on the host and the fields above do
  not say so. **Older keys carry over**: a key with no record takes over the record of the same
  spec's key under the digest of scheduler 0.14-0.17, else the raw-bytes key of 0.13 and earlier
  (marked `carried_from`) at its first `run` or `trust`; a spec matching a recorded key's
  `spec_digest` (the whole spec, scripts aside) starts `provisional` from it (`inherits`), judged
  against its envelope (tecmo owner, 2026-12-13: "We should not distrust jobs so easily"). Each
  key holds the spec path, its `spec_digest` and its runs: mode, run name, Slurm job, host,
  submitted and finished times, exit code, verdict (`green`, `yellow`, `red`, `unjudged`), the
  doctor's report, `warnings` (yellow findings), `steps_ran`, a burn-in's envelope, a
  `skip_ladder` reason.
- **Levels.** `untrusted` (no green smoke and burn-in for the key), `provisional` (both clean),
  `trusted` (a clean, judged full run after that). Clean is exit 0 and a `green` or `yellow`
  verdict. **Red is a danger, yellow is drift** (host-core's job doctor decides: red is
  `vram_spillover`, `swap_thrash`, `rate_regression`, `crash_under_load` and memory creep of 8 GiB
  or more; yellow is `gpu_starved`, `disk_hammering`, `envelope_breach` and moderate creep, each
  judged against its own step's baseline). A yellow finding is a warning on the run record and
  printed, and never demotes. A red run does not count, a trusted key drops to `provisional`, and
  the key has an **open danger** shown by `trust`: the next full run is refused until a burn-in
  with no red finding clears it (a smoke's danger: a smoke). `--skip-ladder` still runs and does
  not clear it. A non-zero exit with no finding neither advances nor demotes.
- **The gate.** A full run of an untrusted key, or of a key with an open danger, is refused,
  naming the commands (a hard refusal, lead 2026-12-10). `--skip-ladder "<reason>"` runs it
  anyway: the reason goes into the run record (the state file's `skip_ladder`) and the trust file;
  such a run never promotes the key or clears a danger.
- **One smoke on each new kind of host.** A proven key still needs one clean run on a host of another
  kind or accelerator (`slurm/cuda`, `colab/cuda`, `local/mps`) before a full run there; no second
  burn-in. All Colab GPUs are one place. Each run records its `place`. An older record is placed by its
  host's entry, and one that names no known host counts for the repo's default host. `trust` prints
  `ran clean on: ...`.
- **A run is not a new job.** For a `drive` job whose name ends in its `drive.run` (`sizes-${RUN}`),
  the key leaves the run out. Any other job is keyed by its whole name.
- **Overrides.** `trust JOB.json` shows how many of the key's full runs skipped the ladder. A
  second `--skip-ladder` in a row on a key prints that the rule or the spec is wrong, not the
  run: ticket it, then fix the check or the job.
- **Resumed runs.** A burn-in is the start of the full run when the job resumes into the same run
  folder. A full run resuming after recorded steps is judged on the steps it runs: the doctor
  judges each marked step against that step's envelope (`steps` in the envelope) and lists them
  (`steps=1 (train)`), and the record keeps `steps_ran`.
- **Design advice.** `vibes-scheduler doctor JOB.json` prints `advice <job>: ...` lines, never a
  failure: no `modes.smoke` (or `serve` probe); no resume (`self_resumes`, `page_marker`, or a
  script that resumes); a `plan.memory_gib` whose `memory_driver` names no measurement; scripts
  that mark steps with no `steps` list of `{name, kind: gpu|cpu}` in the spec; `max_hours` under
  2 h or under 3x the longest full run the key holds (`share-the-5090`).
  Two **warnings**, also never a failure: the job uploads a login (by file name; nothing is opened), and
  the script of a `drive` job names a Drive path or a host's home folder.
- **Unjudged** (no telemetry, no `host_core`, host-core missing on the host): a smoke or burn-in
  with exit 0 counts as green with a printed warning, so a host without host-core does not block
  every job; an unjudged full run never makes a key `trusted` (it stays `provisional`).
- **Re-judging a run.** `vibes-scheduler trust rejudge JOB.json --run NAME|SLURM [--set K=V]
  [--steps FILE] [--telemetry DIR] [--host-core EXE]` runs the local `host-core job-doctor` over a
  recorded, pulled run's telemetry (`<download_to>/telemetry`, or `--telemetry`): for a verdict
  an older doctor gave, before step-aware judging say. `--steps` gives the marks of a run that
  wrote none (reconstructed from its step logs). The new verdict is a new entry inserted beside
  the old one (`rejudged: true`, `rejudged_at`, `doctor` from `host-core --version`, `previous`
  verdict and line, `steps`); the old entry is kept, marked `rejudged_by`, and the level skips it.
  The level then follows the rules above: nothing is bypassed, the verdict is the doctor's. A full
  run is judged against the envelope the key held before it; a burn-in re-judged green keeps its
  new envelope (`envelopes/<key>-<slurm>-rejudged.json`). `trust JOB.json` shows both entries.
- **The speed profile.** A job that times itself with `host_core.Progress` (its rate, the wait for
  each batch, its stages, the settings that shape them) gets one `profile:` line in the job
  doctor's report, which the record keeps. `trust JOB.json` prints it under each run. Before a full
  run the scheduler says what it knows: the last profile, that the loop waited 25% or more of its
  time, or that there is no profile, and names the `job-dust-off` skill when a review looks worth
  it. A job whose full runs finish within half an hour is left alone. It is a notice: speed never
  changes a level or refuses a run (`speed.py`).
- **The envelope.** A burn-in is judged with `--envelope-out <outputs_dir>/telemetry/envelope.json`
  (pulled with the telemetry). After a green burn-in the launcher copies it into
  `<state>/envelopes/<key>-<slurm job>.json` (the record names it). A full run stages the latest
  green burn-in's envelope as the run folder's `BASELINE.json` (an empty file when there is none),
  and job-doctor (at pull and in `status`) runs with `--baseline BASELINE.json` when it is not
  empty. The local copy is the source, so a host clean-up never loses a baseline.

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
  crashes from Nov 5; zelda-characters `.devnotes/primers/5090-wsl-cuda-jobs.md`). The cause was
  hardware-accelerated GPU scheduling (HAGS, now off on the box) with job settings that fail under
  WSL; card-memory headroom was ruled out (owner), so there is no memory ceiling. Every job is
  submitted with `--no-requeue`, and the driver refuses a run Slurm restarted anyway
  (`SLURM_RESTART_COUNT`, exit 3): Dec 8 a job that crashed the host ran again after each reboot,
  five times. The driver raises the open-file limit to the hard limit (CUDA under WSL holds
  descriptors; jobs inherited 1,024). `expandable_segments:True` in a job's env or its setup or
  run script is refused (broken under WSL: the same job failed with it and completed without);
  `doctor` reports it too.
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

The pod-era top-level fields (`gpu`, `max_cost_usd`, `fallback_gpus`, `registry`, `min_vcpu`) are ignored: a
job says what it needs in `host`, and what may be rented and for how much is in the host's entry
([runpod.md](runpod.md)).
