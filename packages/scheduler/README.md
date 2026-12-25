# vibes-scheduler

Portable job launching for a repo with a worker host: the job-file rules the owner set (save as
you go, resource plan, assets by version, the owner's go), upload, submit to Slurm over ssh,
follow, verified pull, replicas by version, the environment build with private git dependencies,
and the booking lines. Stdlib only. Extracted from football-scans' and tecmo-super-bowl's
launchers (project 05).

## What's here

- `vibes-scheduler run|pull|stop|clean|status JOB.json` (and `clean --older-than 7d [--dry-run] [--keep-unproven]` for every old run on a host: a smoke or burn-in run goes after a day, a full run three days after its Drive receipt, a full run with no receipt is listed a day before it goes, held runs stay (`host hold`), and every other run past the age goes, pulled or not, each reason logged, unfinished ones too unless Slurm or a live PID holds them; a run a symlink under the host root points into is kept and reported; `--keep-unproven` deletes only finished runs proven pulled (the PULLED marker, or every output folder under `OUTPUTS` marked or covered by the local record; `outputs_elsewhere` runs hold nothing to lose); broken links under the host root are warned about after a pass; the same pass runs after every job with the host's `retention` age, default `7d`) and `vibes-scheduler assets manifest|push|status`:
  the commands (`vibes_scheduler.cli`).
- **One job, any host: [docs/portable-jobs.md](docs/portable-jobs.md)**, the page to read before writing or
  moving a job: what it declares (its tier), what it may assume, what each kind of host gives.
- `vibes-scheduler where JOB.json [--mode M] [--set K=V] [--json]`: every host, its tier, whether the job
  fits and why, from the files alone ([where a job fits](docs/spec.md#where-a-job-fits)).
- `vibes-scheduler run JOB.json --host H --book PRICE` and `pod status|end --host H`: a RunPod pod rented
  for one run and given back ([runpod](docs/runpod.md)). Without `--book` it prints the price and books
  nothing.
- `vibes-scheduler new parts|result NAME --recipe R --reads F --writes F`: a new job's spec and script
  ([start from the template](docs/drive-jobs.md#start-from-the-template)).
- `vibes-scheduler doctor JOB.json...`: uploads that miss uv workspace closure paths; warns about an
  uploaded login, a path that belongs to one host, and a container that only some hosts run.
- **This machine as a host** (`"kind": "local"`), for small runs named with `--host`
  ([local](docs/scheduler.md#this-machine-kind-local)).
- **Colab and Drive:** a Colab job reads and writes Drive through `colab drivemount`, approved in a Rex
  pane (expected and proper, never rclone on a VM): `docs/scheduler.md`, "Google Drive on a Colab VM".
- `vibes-scheduler places`: one table of this Mac, the hosts and Drive: used, budget, change and
  the biggest folders ([places](docs/storage.md#places-places)). After 3 days over a budget, `run`
  refuses new full runs ([host budgets](docs/disk-budget.md#host-budgets)).
- `vibes-scheduler host hold RUN... --until DATE --why TEXT` (or `--release`): keep runs, or a name
  pattern's runs, from every deletion ([holds](docs/storage.md#holds)).
- `vibes-scheduler storage [--host H | --gdrive [SPEC]] [--fix] [--dry-run] [--force] [--json]`: the storage
  doctor on a host's repo folder or the repo's Drive folder (records, sizes, budgets, leases; the
  Mac doctor's findings), run after every job too; `--fix` prunes caches over budget and expired
  scratch ([storage doctor](docs/storage.md#storage-doctor-storage)); with `--gdrive`, `--fix` moves
  expired Drive scratch to the trash ([fix on Drive](docs/storage.md#fix-on-drive)).
- `vibes-scheduler host rm --host H PATH... [--replica-of LOCAL] [--dry-run]`: safe delete on a
  host (link guard, replica proof, the host's cleanup log, new broken links)
  ([safe delete](docs/storage.md#safe-delete-host-rm)).
- `vibes-scheduler run JOB.json --mode smoke|burnin|full [--skip-ladder REASON]` and
  `vibes-scheduler trust JOB.json` (and `trust rejudge JOB.json --run R` with the current doctor): the proving ladder ([spec.md](docs/spec.md#the-trust-ladder-smoke-burn-in-full)).
- `vibes-scheduler queue run|status JOB.json [--set K=V ...] [--host H]`: a queue job (`queue`
  field) to its end from the Mac: the ladder once under one run name, full chunks until the VM
  counts nothing left from the product, restarts on a refusal or a lost Colab session,
  `max_failures` in a row stop it, the declared mirror kept after each chunk
  ([queue jobs](docs/scheduler.md#queue-jobs)).
- `workspace`: `expand_upload`, `closure`, `members`, `problems` (a `workspace` upload entry).
- `Repo.load(root)` / `Repo.find()`: a repo from its `scheduler.json` (hosts, assets, state).
- `Ctx(repo, job_file, host, values, mode=...)` with `commands.run | stop | clean`, `collect.pull`, `status.status`.
- `spec`: `self_resumes`, `checkpoint_problem`, `held`, `plan_problems`, `resume_problem`, `asset_env`, `asset_check`, `telemetry_mode`, `telemetry_problem`, `plan_command_problem`.
- `matching`: `match`, `facts`, `problem`, `fitting`, `gate`, `job_env`; `where.where`; `tiers`: `LADDER`, `CARDS`.
- `assets`: `make_manifest`, `push`, `status`, `verify_script`.
- `environment`: `wants_private_git`, `git_env`, `build_environment` (agent-forwarded build; deprecated).
- `wheels`: `locked`, `build`, `stage` (private packages as locked wheels, `environment.packages`).
- `envs` (`environment.recipe`): environments keyed by recipe and platform in the host's store
  `<root>/envs/<recipe>-<key>`, built once under a lock, shared by every run, a Drive tier for
  hosts that forget (`env_cache`), and `vibes-scheduler clean --envs [--dry-run]` eviction (newest
  two per recipe, 14 days, never one in use); `env_store` / `env_host` are the host-side helper
  ([environments](docs/scheduler.md#environments)).
- `watch`: job health: `Watch`, `watch_for`, `judge` (job-doctor on the host), `PLAN_SENTINEL`.
- `trust`: `trust_key`, `standing`, `gate`, `describe` (`job-trust.json` in the state folder).
- `rejudge`: `rejudge` (the current job doctor over a recorded run's pulled telemetry).
- `booking`: `busy_line`, `free_line`, `busy_from_job`, `open_busy`, `is_heavy`.
- `health`: `health_line`, `ghost_scan` (RUNNING jobs older than the host's boot), `ghost_message`.
- `ssh.Remote`, `ssh.Session`; `values.subst`.

## Tests

`tests/` starts no process and no shell. It runs on `FakeRemote` (`tests/conftest.py`: scripted
replies, every command recorded) and asserts the commands sent, how their answers are parsed, and
the generated bash as text.

Docs: [what it owns and how a run goes](docs/scheduler.md), [the job spec and the owner's
rules](docs/spec.md), [assets](docs/assets.md), [private git in the build](docs/environment.md),
[how a repo adopts it](docs/adopting.md).
