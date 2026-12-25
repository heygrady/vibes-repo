# How a repo adopts the scheduler

A repo keeps its job files, scripts, asset registry and hosts file. It adds one file at its root.

## 1. `scheduler.json`

```json
{
  "hosts": "tools/rented-gpu/hosts.json",
  "assets": "tools/rented-gpu/assets.json",
  "state": ".local/rented-gpu",
  "name": "my-repo",
  "environments": "vibes.json",
  "pullRecord": { "workRoot": ".local/work/gpu-host", "leaseDays": 7 },
  "yield": { "prefix": "background-", "shared": "shared/background/out" },
  "requirePlan": false,
  "relativeDownloads": false,
  "requireDrive": false,
  "downloadResolver": "tools.paths:download_root",
  "workspaceData": "tools/rented-gpu/package-data.json"
}
```

All paths are relative to the repo root; only `hosts` is required. `name` prefixes container
image tags (`localhost/<name>-<containerfile>:<sha12>`). `state` holds the per-job JSON state
(mode 600; default `.local/scheduler`). `downloadResolver` (`module:function`, importable from the
repo root) maps `(repo, job)` to the local output folder, for a repo whose archive link needs its
own helper. `workspaceData` is optional: runtime folders per uv package for `workspace` uploads
([spec.md](spec.md#uploading-the-uv-workspace-workspace)).

## 2. `hosts.json`

```json
{ "default": "worker",
  "hosts": { "worker": { "ssh": "user@machine", "root": "<host path>", "path": ["<host bin>"] } } }
```

`ssh` is an ssh target (a `user@host` or an alias), with an optional `port`. `kind` is `slurm` (the
default), `colab`, `ssh` (a plain machine with no Slurm: [scheduler.md](scheduler.md#plain-ssh-hosts-kind-ssh))
or `local` (this machine, only when named: [scheduler.md](scheduler.md#this-machine-kind-local)). A host may instead give `user` and
`environment`, with the machine named by `environments.<environment>.host` in the `environments`
file (the repo's `vibes.json`), the one place the machine is named. `root` holds `runs/<name>` and
`shared/`; `path` is prepended to `PATH` for every remote command. `host_core` (optional) is the
`host-core` executable on the host (an absolute path, or a name on `path`), installed once from a
pinned vibes-model tag outside any job's venv (`uv tool install` or a venv under `<root>/shared`):
the driver samples every run with it and `pull` and `status` judge with it; without it runs go
unsampled with a warning ([spec.md](spec.md#job-health-sampling-judging-the-plan-step)).
`tier`, `gpu_gib`, `ram_gib` and the other [host facts](scheduler.md#host-facts) decide which jobs fit. Host
names and paths live in this file, never in the package.

## 3. Run

```sh
uv run vibes-scheduler new parts NAME --recipe R --reads DRIVE_FOLDER --writes DRIVE_FOLDER
uv run vibes-scheduler run tools/rented-gpu/jobs/JOB.json --set KEY=VALUE
uv run vibes-scheduler where JOB.json               # the hosts it fits, and why
uv run vibes-scheduler pull|stop|clean JOB.json     # clean takes --force, stop --release
uv run vibes-scheduler clean --older-than 7d [--dry-run] [--keep-unproven]   # bulk: the age rule (pulled or not, logged); keeps linked-into runs; --keep-unproven restores the proof rule
uv run vibes-scheduler status
uv run vibes-scheduler assets manifest|push|status
```

From the repo (or below it): the repo is the nearest folder with a `scheduler.json`; `--repo DIR`
names one. As a library: `Repo.load(root)`, then `Ctx(repo, job_file, host, values)` and
`commands.run(ctx)`; tests pass a `Remote` whose `run` returns canned answers.

## 4. Depend on it

Link it while both sides move, pin it after the release (cross-repo skill):
`yarn repo-doctor link ~/projects/vibes-repo/packages/scheduler`, later
`yarn repo-doctor pin vibes-scheduler`. Add it as a dependency of the member that holds the jobs
(a virtual member such as `tools/<x>` for a folder of scripts). The repo's own tests of its job
files (every job declares its checkpoint, no machine path) call `vibes_scheduler.spec`.

## What stays in the repo

Job files and their scripts, `assets.json` and its asset entries, `hosts.json`, container files,
queues and drivers built on the launcher (a background queue, a multi-chunk driver), the model or
dataset code a job runs, and its storage policy. The package never imports the repo.
