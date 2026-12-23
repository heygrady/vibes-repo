# vibes-scheduler: what it owns

The question every caller asks: **"run this job file on that host, with the owner's rules
enforced, and bring its outputs home verified."** Not: which machine to pick (the owner or the
agent picks), what a job computes (the repo's scripts), or where an asset's record lives (the
repo's storage policy).

It is the machinery of project 05 (`.devnotes/projects/05-vibes-scheduler`), extracted from the
two launchers football-scans and tecmo-super-bowl grew. The launcher is for a **worker host**: a
machine reached over ssh that queues jobs through Slurm, a plain ssh machine, a Colab VM, or this
machine itself. Stdlib only; no ML dependency.

## The parts

| Module | Owns | Doc |
| --- | --- | --- |
| `repo` | `Repo`: root, hosts file, asset registry, state folder, policies, from `scheduler.json` | [adopting.md](adopting.md) |
| `spec` | the job-file rules: checkpoint, held, resource plan, assets as env | [spec.md](spec.md) |
| `host`, `commands` | one job on one host: preflight, stage, submit, stop, clean | below |
| `control` | the seam between kinds of host: `launch`, `state`, `ended`, `stop` for Slurm, detached (ssh), Colab and local | below |
| `follow`, `collect` | following a run to its end; pulling, judging and recording it | below |
| `local_host`, `portable` | this machine as a host: its folder, its free memory, ending a job whole; shell forms that work with GNU and BSD tools | [below](#this-machine-kind-local) |
| `new`, `job_lib` | the job template and the shell helpers a script sources | [drive-jobs.md](drive-jobs.md#start-from-the-template) |
| `spec_doctor`, `portability` | `doctor`: what a spec's uploads miss, and what ties it to one machine | [spec.md](spec.md) |
| `trust_place` | which kinds of host a job has run clean on | [spec.md](spec.md#the-trust-ladder-smoke-burn-in-full) |
| `driver` | the batch script, the Slurm request, the pod-to-host path rewrite | below |
| `watch` | job health: the sampler around the run, the plan step, job-doctor at pull and status | [spec.md](spec.md#job-health-sampling-judging-the-plan-step) |
| `trust` | the proving ladder: run modes' trust key, `job-trust.json`, the full-run gate, burn-in envelopes | [spec.md](spec.md#the-trust-ladder-smoke-burn-in-full) |
| `serve` | server jobs: the `serve` field, the wrapper that health-checks, probes and stops a server, the clean stop | [spec.md](spec.md#server-jobs-on-the-ladder) |
| `environment` | the environment-build step with private git dependencies (deprecated: use `wheels`) | [environment.md](environment.md) |
| `wheels` | private packages onto a host as locked wheels built on the Mac (`environment.packages`) | [below](#private-packages) |
| `envs`, `env_store`, `env_host` | job environments by recipe: the host store, the Drive tier, eviction (`env_store`/`env_host` also run on the host) | [below](#environments) |
| `transfer`, `pull` | uploads (tar and sha256-checked parts) and verified pulls | below |
| `assets` | manifests, replica push, host-side verify, status | [assets.md](assets.md) |
| `booking` | the shared-resource ledger lines | below |
| `ssh` | `Remote` (the only place ssh is spawned), `Session` state | below |
| `queue_spec`, `queue_host`, `queue_loop`, `queue_live` | queue jobs: the `queue` field, the host count (`vibes_queue.py`), the Mac loop to the queue's end | [below](#queue-jobs) |
| `matching` | does a job fit a host: needs, host facts, gaps, `where`, the `JOB_*` variables | [spec.md](spec.md#where-a-job-fits) |
| `colab` | Google Colab backend (`"kind": "colab"` in `hosts.json`): `ColabRemote` over `colab ssh --proxy-mode`, detached `PID` launch, session provisioning with fallback GPUs, auto-stop on finish | below |
| `detached` | job control with no Slurm (`colab`, `ssh` and `local` hosts): the detached `PID` launch, `kill -0` state, the process-group stop, one job at a time on an `ssh` host | [below](#plain-ssh-hosts-kind-ssh) |

## How a run goes

`vibes-scheduler run JOB.json` checks the host answers, reattaches when the job is already queued
or running, pulls only when it has finished (`--resume` continues a checkpointed or self-resuming job over its
finished parts, `--rerun` sets the outputs aside and starts again), and otherwise:

1. **Preflight** (`host.preflight`): the job [fits the host](spec.md#where-a-job-fits), not held, checkpoint declared, resource plan stated, every
   named asset verified on the host; then the trust gate (`trust.gate`): a full run needs a green
   smoke and burn-in for its spec, or `--skip-ladder "<reason>"`. Refusals happen before anything
   is sent. `--mode smoke|burnin` runs a ladder stage as its own run (`<name>-smoke`).
2. **Upload** (`workspace.expand_upload` turns a `workspace` entry into `paths`; `transfer.upload`): tar for small files, parallel sha256-checked parts for files of
   `chunk_mb` (default 256) or more; a rerun of the same files is skipped.
3. **Submit** (`host.submit`): `job.env`, `setup.sh`, `run.sh` (paths rewritten), the driver, then
   `sbatch`. A job with `environment.packages` has its private packages built as wheels on the
   Mac and uploaded first ([below](#private-packages)); one with the deprecated
   `environment.private_git` first builds its environment as its own Slurm job (`environment.md`).
4. **Follow** (`follow.py`): tails `run.log`, pulls finished parts as they land, waits out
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
5. **Pull** (`pull`): every file is checked against the sha256 the host computed (NVIDIA's compile
   cache, any `.nv` folder, stays on the host); a folder is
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
  hash fails the run loudly; every time in a container, unless the job names a recipe), then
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

## Host facts

What a host has, in its `hosts.json` entry, read by `run` and `where`
([spec.md](spec.md#where-a-job-fits)). All are optional; one that is absent takes the default, or is
unknown and refuses nothing.

| Fact | Default |
| --- | --- |
| `accelerator`: `cuda`, `mps` or `none` | Colab: `cuda` with a `gpu`, unknown with a `tpu`, else `none`. `local`: `mps`. Others: `cuda` when `gpu_gib` is given, else unknown |
| `gpu_gib`, `ram_gib`, `cpus` | unknown |
| `containers`: true or false | true on a Slurm host, false on Colab, ssh and local |
| `endpoints`: `{"qwen4": "http://127.0.0.1:8080"}`, as reached from that host | unknown; `{}` says it has none |
| `spends`: true when a run costs money | true on Colab, else unknown |

## Google Colab hosts (`"kind": "colab"`)

A host entry in `hosts.json` with `"kind": "colab"` runs the same job specs on Google Colab via
`google-colab-cli` (`colab`). No `ssh` field is needed; `ColabRemote` uses OpenSSH
`ProxyCommand="colab ssh --proxy-mode -s <session>"` (including `-A` agent forwarding for
the deprecated `environment.private_git`). Fields: `gpu` (`T4`, `L4`, `A100`, `G4`, `H100`), optional `tpu`,
`high_mem`, `fallback_gpus`, `provision_timeout_s` (default 90), `auto_stop` (default `true`:
terminates the VM once `pull_all` completes so idle Compute Units are never burned), and optional
`root` (default `/content/gpu-jobs`) and `assets_home`. Because Colab has no Slurm, `driver.sh`
runs detached (`PID` file), state polls `kill -0`, and `status` reads `colab usage` and
`colab sessions` without allocating a VM.

**Never set `high_mem`** (Colab's `--high-mem`): it costs far more and none of our projects has ever needed it; the standard shape already brings plenty of RAM (A100/G4/H100: about 80 GB). Turn it on only after a smoke test hits a real host-RAM limit and you can show why the job needs the RAM; write that reason beside the host entry.

**One session at a time, for the whole account** (owner, 2026-12-21), whatever the repo or card. `run` reads
`colab sessions` before every try and stops, naming the live session, instead of retrying: a retry could
take the slot while the other job changes machines. Wait until that job's whole queue is done. A live session of the host's own name is reused, unless it is a
CPU machine and the host names a `gpu`.

### Google Drive on a Colab VM

Permissions and job patterns for every machine: the `google-drive` skill. This section is what the
scheduler does.

**The standard way for a Colab job to read and write Drive is Colab's own mount** (owner, 2026-12-21:
"using rex to get the permissions for writing to the drive is expected and proper and should not be
avoided, it's just how it works... It's easy and there's no need to fight it").
`colab drivemount -s <session>` mounts My Drive at `/content/drive/MyDrive/` for the life of the
session (host setting `gdrive_mount`). The consent step needs a person at a real terminal (a Google
page, then Enter; it fails within seconds without a TTY, which an agent's shell lacks), so the
agent opens it in a Rex pane next to its own:

```sh
rex split --split=below -- zsh -c 'colab drivemount -s <session>; echo "exit code $?"; read'
```

and waits on `rex capture -b <block>` until the pane shows `exit code`. One approval per session.

- **Expected, not a fallback.** Never avoid it or work around it: no rclone on the VM, no
  service-account write attempts, no skipping Drive.
- **The job side** waits for the mount directory, logging `waiting for Drive mount` (the phrase the
  scheduler and a driver script watch for; `vibes_store.drive.wait_for_mount`), then reads its
  inputs and writes its outputs there. The scheduler's queue steps do this themselves: they say the
  `colab drivemount` line and run `on_mount_wait` (below). Worked example:
  football-scans `tools/rented-gpu/jobs/media_guides_long.sh` (`run_mode` opens the pane when the log
  says the run waits) and `media_guides_run.sh` (the mount wait).
- **Reading only** may also use Google's client with a read-only service-account key
  (`drive.readonly`). The key cannot create files: a service account owns no storage, so Drive
  returns 403 `storageQuotaExceeded`. Writing goes through the mount.
- **No rclone on a Colab VM.** VMs dropped their ssh link within minutes of rclone reading Drive
  (football-scans, 2026-12-15; tecmo-super-bowl, 2026-12-21, where several L4 runs died). The
  mount also needs `fusermount3`, which Colab lacks. Facts: `packages/store/docs/drive.md`.

## Plain ssh hosts (`"kind": "ssh"`)

A host entry with `"kind": "ssh"` is any Linux machine reached over plain ssh with no Slurm: a
rented pod (RunPod), a cloud VM, a spare box. Transport is the same `Remote` as a Slurm host; job
control is Colab's (the `detached` module): `driver.sh` starts under `setsid` with its `PID` in the
run folder, state polls `kill -0`, `stop` signals the driver's process group. The scheduler never
stops, terminates or tears down the machine: a booked pod is kept until its owner lets it go.

```json
"runpod-3090": {
  "kind": "ssh",
  "ssh": "root@64.119.209.250",
  "port": 6762,
  "root": "/workspace/gpu-jobs",
  "path": ["/root/.local/bin", "/usr/local/bin", "/usr/bin", "/bin"],
  "uv_cache_dir": "/workspace/cache/uv",
  "hf_home": "/workspace/cache/huggingface",
  "gpu_gib": 24,
  "ram_gib": 62,
  "min_free_gib": 20
}
```

- **Fields**: `ssh` (a `user@host` or an ssh config alias), optional `port` (sent to ssh as `-p`
  and to rsync's `-e`; uploads, pulls and assets all use it), `root`, `path`, and the same
  optional fields as a Slurm host (`uv_cache_dir`, `hf_home`, `min_free_gib`, `retention`,
  `soft_budget_gib`, `assets_home`, `host_core`, `rclone_remote`) and the [host facts](#host-facts).
  An `ssh` host also gets `StrictHostKeyChecking=accept-new`: a fresh pod's key is learned on the
  first call (BatchMode would refuse it), a changed key is still refused. `sqlite3_rsync` takes no
  port: a host that pushes sqlite assets by changed pages is named by an ssh config alias.
- **One job at a time.** `run` refuses a submit while another run's driver on the host is alive
  (a `PID` that answers `kill -0` and no `DONE`), naming it, before anything is uploaded. A
  running background job (the repo's `yield` prefix) does not block a foreground one: it is told
  to step aside as on a Slurm host.
- **No resource enforcement.** `host.cpus` and `host.mem_gb` still size the thread caps in
  `job.env`, but nothing enforces them (no Slurm, no cgroup): `health` and the ghost check read
  nothing; the driver's own `max_hours` bound still ends the run.
- **No containers.** There is no podman: a recipe is built in the host's environment store, as on
  Colab; a private-git build runs `build.sh` in the `ssh -A` session under `timeout`.
- **Persistent disk.** Unlike a Colab VM it keeps its disk: retention, `clean --envs`, the storage
  doctor and `host rm` all work on it; asset replicas live under `assets_home`, default
  `<root>/assets` (the registry's `home` names the Slurm machine's disk), verified by a direct run
  of the check script. `status` lists the live run drivers in place of the Slurm queue.

## This machine (`"kind": "local"`)

For small runs beside the work: a smoke, a small fill, a CPU job. It is used only when named with
`--host`; a hosts file whose default is a local host is refused.

```json
"mac": {
  "kind": "local",
  "path": ["/opt/homebrew/bin"],
  "rclone_remote": "gdrive",
  "drive_root": "projects/my-repo"
}
```

- **Everything stays under `root`** (default `.local/jobs` in the repo). The scheduler makes the
  folder and marks it with an `asset.json`. It refuses a folder with other files in it that it did not
  make, the repo or home folder, and a job whose name, uploads or `outputs_dir` lead outside.
- **A job must fit what is free.** `plan.memory_gib` is required. The run is refused when it would leave
  under 4 GiB of memory (`reserve_gib`) or 15 GiB of disk, or when more than 8 GB of swap is in use.
  A `gpu: any` job's `host.gpu_gib` counts too: the GPU shares the memory. This is checked at launch
  only; nothing limits a job once it runs.
- **One job at a time**, started detached, with `max_hours` as its bound.
- **`stop` ends every process of the job**, including one that left its parent or made a session of its
  own: TERM, 60 seconds to file what is finished, then KILL. A run that ends by itself or at `max_hours`
  ends its process group only: a child that made its own session *and* lost its parent can outlive it.
- **Uploads** of 8 MB or more are cloned on the same APFS disk and take no space. A copy over 1 GiB is
  announced.
- **No containers and no CUDA.** `JOB_DEVICE` is `mps`; a host entry with `"accelerator": "none"` makes
  it `cpu`. Commands get a small clean environment, not your shell's.
- Refused here: `assets push`, `host rm --replica-of`, and `clean --uv-cache` when the cache is the
  machine's own.

### Where the Drive login starts: `drive_root`

`drive` paths are under the repo's Drive folder (`projects/<name>`), counted from My Drive. An rclone
login can start lower. `drive_root` says where, so one spec reaches one folder from every host. Absent,
the login starts at My Drive. A login that starts beside or below the repo's folder is refused, because
writing through it would make a second copy of the folder. `"rclone_remote": "gdrive,root_folder_id=root"`
starts at My Drive whatever the remote's own setting; it serves every repo, but is not yet tried in a job.

## Queue jobs

A job with a `queue` field works through a list of items until the product holds them all
(ticket `261218-standards-scheduler-queue-jobs`; it replaces football-scans' hand-written chunk
drivers). The scheduler owns the loop; what is left, and how an item becomes a receipt, are the
repo's.

```json
"queue": {
  "items": "gdrive:media-guides-ocr/queue/${QUEUE}.txt",
  "done": "gdrive:media-guides-ocr/pages",
  "left": "media_guides_drive:left",
  "python": "/workspace/ocr18-venv/bin/python",
  "chunk_hours": 21,
  "max_failures": 3,
  "mirror": [".archive/media-guides-ocr/pages"],
  "drive": "gdrive:",
  "on_mount_wait": "rex split --split=below -- colab drivemount -s {session}"
}
```

- **Paths.** `items` (the queue file, one item per line) and `done` (the product whose contents
  are the receipts) are `gdrive:<rel>`, under the repo's Drive folder (`projects/<repo>/<rel>`),
  or a host path (`/workspace/...` is rewritten like every job path). On the VM a `gdrive:` path
  is under the host's `gdrive_mount` (Colab: `/content/drive/MyDrive`); a host with no mount is
  refused, since a VM never gets the owner's rclone token. On the Mac (the mirror) it is rclone
  at `drive` (football-scans' `gdrive:` is already rooted at its repo folder), default
  `<rclone_remote or gdrive>:projects/<repo>`.
- **What is left** (`left`, the repo's hook) is computed on the VM from the product, never from
  host state, so a fresh VM, a restarted chunk or a cleared run folder all get the same answer.
  `module:function` is imported under `python` (default `python3`; the job's `env` gives it a
  `PYTHONPATH`) and called as `function(items: Path, done: Path) -> Iterable[str]`; anything else
  is a shell command run with `QUEUE_ITEMS` and `QUEUE_DONE` set, printing one item per line.
- **On the host.** The launcher stages `vibes_queue.py` (`queue_host.py`, stdlib) and
  `vibes_drive.py` in the run folder, writes the job's `run_script` as `queue-run.sh` and a
  wrapper as `run.sh`: wait for the Drive mount (`mount_wait_s`, default 3600, saying `waiting
  for Drive mount`), count (`queue/left.txt`, `queue/state.json` with `items` and `before`), run
  nothing when nothing is left (`<name> is done`, `queue/EMPTY`), else `queue-run.sh`, then count
  again (`after`). job.env gives the run step `QUEUE_LEFT` (its work list), `QUEUE_ITEMS`,
  `QUEUE_DONE`, `QUEUE_DIR`, `QUEUE_NAME` and `QUEUE_CHUNK_SECONDS` (`chunk_hours`, capped by the
  mode's `max_hours`: the job stops taking items by then; `max_hours` is the hard bound and must
  be at least `chunk_hours`). A queue chunk's ssh pull is never failed for pulling nothing: the
  product is its result.
- **`vibes-scheduler queue run JOB.json [--set K=V ...] [--host H]`**, a long-running Mac loop
  (`queue_loop.drive_queue`, the world behind `queue_live.Live`). The run name is the spec's
  `name` with the `--set` values, the same for every chunk (the trust key includes the name, so
  the queue earns trust once; never put a timestamp in it). Each step is `run --rerun
  --keep-session` in the next rung the trust ladder still needs (smoke, then burn-in; none once
  the key is provisional, a burn-in for an open danger), then full chunks. After each step the
  loop reads `queue/state.json` over ssh.
  - **Failures** (each counted, the count reset by a good step): a refusal (preflight, the trust
    gate, a host that does not answer), an exit other than 0 or 124 (the driver's bound: items
    finish by receipt), a lost host, and a full chunk that ends green with nothing done (`after`
    not below `before`). `max_failures` (default 3) in a row stop the loop (exit 1) and stop the
    Colab session; a failed step waits 2 minutes before the next.
  - **A lost host.** On a Colab host each step's watchdog asks, after `LOST_POLLS` (20, 10 min)
    failed reads in a row, whether the session still exists (`colab status`): gone ends the step
    (`follow.SESSION_LOST`, nothing to pull) and the next step provisions a new session; alive
    takes back a stale ssh slot (`colab ssh --force`). A persistent host waits out network loss.
  - **The Drive mount.** When the VM says `waiting for Drive mount`, the loop says the
    `colab drivemount -s <session>` line once per step and runs `on_mount_wait` (a Mac shell
    command, `{session}` filled in) once.
  - **The mirror.** After each step that counted, each `mirror` target (repo-relative or
    absolute, on the Mac) is checked against the Drive product by name and size
    (`vibes_store.drive` `parity`) and copied when out of step, then checked again; a mirror never
    deletes (files only in the target are counted and kept), and a failed mirror is a line, not a
    failure.
  - **Done** when a count says nothing is left (`after` 0, or `before` 0 and no run): the mirror
    is kept, the Colab session stopped, exit 0.
  - **Restart-safe.** `<state>/queue-<name>.json` holds the phase, the failures in a row, the
    steps, the last count and the mirror line, and the loop's pid (a second loop on the same
    queue is refused). A running chunk is reattached (`run`'s own rule); Ctrl-C detaches (130)
    and is not a failure. A queue that was done or stopped starts again with its count cleared.
- **`vibes-scheduler queue status JOB.json [--set K=V ...]`** prints the phase, whether the loop
  runs, left and done of the items (the VM's last count, with its time), failures in a row of
  `max_failures`, the steps, the trust level, the last step and the mirror line, from the Mac's
  state alone (no host, no Drive).
- Refused at preflight: unknown `queue` fields, a missing `items`, `done` or `left`,
  `chunk_hours` past `max_hours`, Drive paths on a host with no mount, `mirror` with a `done`
  that is not on Drive, and a server job (`serve`).
- Tests: `test_queue_spec.py`, `test_queue_loop.py`, `test_queue_live.py`, the watchdog in
  `test_follow.py`.

## Booking lines

`booking.busy_line`, `free_line` and `busy_from_job` write the ledger forms
`- <who>: heavy busy (HH:MM, about N min, ~X GiB peak, GPU|CPU): <what>.` and
`- <who>: heavy free (<when>, <what happened>).`; `open_busy(log_text)` reads who still holds a
heavy slot. The package formats and reads; it never writes a repo's log.

## Testing

No test starts a process: no shell, network, ssh, Slurm or GPU. `tests/conftest.py`'s `FakeRemote`
answers each host command from a script and records it, and `FakeRunner` stands in for local
processes, so a test asserts what was sent and how the answer was read. Generated bash is asserted
as text. A change to the generated scripts is proved once by a small job on a real host, not by a
test that stays. Each test file's docstring states its design goal.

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
- Then the host's Drive input cache (`<root>/drive-cache`): an input no run has used for 7 days
  goes (`drive_host.CACHE_DAYS`), and so does a download nobody finished; one a run still links to
  stays. A Drive job does this itself when it starts, so this is for a machine that runs few jobs.
- On a `local` host where no job has run yet, `clean` says so and exits 0. `disk-upkeep`'s
  `daily-expire.sh` runs it for every `local` host.
- After every job the pull step runs the same pass for the repo on that host with the host's
  `retention` age (`hosts.json`, default `7d`); a failure is said, never raised. Colab hosts skip it
  (an `ssh` host runs it: with no Slurm queue, a live `PID` alone keeps a run).

## Storage doctor (`storage`)

`vibes-scheduler storage [--host H | --gdrive [SPEC]] [--fix] [--dry-run] [--json]` is the Mac
doctor's check (`repo-doctor storage`, ADR 0005) for the repo's folder on a host and on Drive
(ticket `261218-standards-remote-storage-doctor`; tests `test_storage.py`, `shell_storage.py`):

- **The walk.** On a host, `storage_host.py` is staged as `<root>/envs/.tool/vibes_storage_host.py`
  and run with the host's `python3` over the host root (the repo's folder, `shared/` included):
  every `asset.json`, sizes in bytes on disk (hard links once, symlinks not followed). With
  `--gdrive`, a Colab host walks its Drive mount (`<gdrive_mount>/projects/<repo>`); any other
  reads Drive from the Mac through `vibes_store.drive` over rclone (`rclone lsjson -R --files-only` for sizes, `rclone cat`
  for each record) at `<rclone_remote or gdrive>:projects/<repo>`, or at `SPEC` (`gdrive:` when
  the remote's root is already the repo folder). A Colab VM itself is refused: it is thrown away.
- **What it sees.** The root's own record is ignored (it declares the repo's share). A folder with
  a record is an asset; folders below are walked only for nested records; an `external:` record
  belongs to another repo and is not walked. A folder with no record and a record somewhere below
  is a container, and each of its other children needs one. `runs/` and `envs/` at the root are
  the scheduler's (`clean --older-than`, `clean --envs`). `cleanup-*.txt` at the root is ignored.
- **Findings** (the Mac names; red unless said): `storage-undesignated` (no record, no parent
  record: a folder or a loose file, with its size), `storage-bad-record` (bad JSON or fields, a
  cache without `rebuild`, a bad budget), `storage-no-lease` (scratch without `lease.until`),
  `storage-lease-expired` (`until` past, or the `closes` ticket closed in the local repo; scratch
  says "deletable by policy"), `storage-over-budget` (`budget_gib`, a number, or the Mac's
  `"budget": "10 GiB"`), and for `keep`: `storage-keep-unbounded` (warning: neither a budget nor
  `versions`) and `storage-keep-grown` (past twice its recorded `size_gib`).
- Exit 1 when the report has a red finding. `--json` prints the rows and findings.
- **`--fix`** (hosts only; Drive is report-only for now): scratch past its lease (not record
  `this`) is deleted, and each cache over budget loses units oldest first (by the newest mtime
  inside each) until it fits; a child holding over half the cache with several entries (`hub/`)
  is opened up instead, at most three levels down. An image shard cache (`segments/`) loses single
  segments, never the whole. Both go through the safe delete below;
  `keep`, `sync`, `archive` and `checkout` are never touched. `--dry-run` lists them.
- **After every job** the pull step prints the report's summary line and its red lines (no fix),
  beside `clean --older-than` and `clean --envs`; never fatal, Colab skipped. The walk took about
  a second on the 5090's 154 GiB share (2026-12-18).

## Safe delete (`host rm`)

`vibes-scheduler host rm --host H PATH... [--replica-of LOCAL] [--why TEXT] [--dry-run]`, and
the same core under `storage --fix` (ticket 261215; tests `test_safe_delete.py`). Agents delete
host folders with it, never with `rm` by hand.

- A `PATH` is absolute or relative to the host root, and must be a plain normalized path strictly
  inside the host root (or the host's `assets_home`); anything else is refused.
- **Link guard.** One `find <root> -type l` lists every link with its target (relative targets
  resolved from the link's folder); a path that a link outside it points into is refused: "a
  product lives here: move it to its record or an asset, then repoint".
- **Replica proof.** With `--replica-of`, `rsync -rn --ignore-existing --out-format=%n
  host:PATH/ LOCAL/` must list no file (nothing exists only on the host); with several paths,
  `LOCAL` is their parent and each is compared with `LOCAL/<name>`.
- Each deletion appends a line to `<root>/cleanup-<date>.txt` on the host: the time, the path,
  its size (`du -sk` before), who (`host rm` or `storage --fix`) and why (with the replica proof).
- After the pass, broken links (`find -xtype l`, retention's exclusions) that were not broken
  before are a warning. Exit 1 when anything was refused. Colab hosts are refused.

## Environments

A job names a **recipe** instead of building its environment in its run folder (ticket
`261218-scheduler-env-cache`, GitHub Actions' cache applied to job hosts):

```json
"setup_script": "jobs/paddle_vl18_setup.sh",
"environment": {"recipe": "paddle18", "inputs": ["packages/ocr-paddle/pins.txt"]}
```

- **The key.** The environment is `<host root>/envs/<recipe>-<key>/`. `key` is 16 hex of sha256
  over the recipe name, the setup script as written (before the host path rewrite, so the run's
  name never enters it), each `inputs` file (repo-relative, read on the Mac), the uploaded lock
  files the driver's `SETUP_KEY` reads (`uv.lock`, `pyproject.toml`, `package.json`, `yarn.lock`,
  `requirements*.txt` under the run folder), the host's **platform tag**, and the store's absolute
  path. Same recipe and inputs on the same platform = one environment for every job and run.
- **The platform tag** (`ENV_PLATFORM`), computed on the host:
  `<os id><version>-py<M.m>-cuda<driver major>-sm<compute cap>` (`ubuntu22.04-py3.12-cuda570-sm89`),
  `...-cpu` with no `nvidia-smi`, `...-gpu-unknown` when it answers oddly.
- **Built once.** The driver takes `flock -x` on `<name>.lock`; a `READY` environment skips setup
  (`[driver] environment <name> ready (...): setup skipped`); otherwise it restores from the
  Drive tier, or runs `setup.sh` with `ENV_DIR` to build into and writes `READY` when it exits 0.
  A failed build deletes the folder (`nothing kept`). A second run waiting on the lock finds
  `READY` and skips. Then the lock is held shared for the whole run (`clean` cannot evict an
  environment in use), `last_used` (`<name>.last_used`) is touched, and the run's `job.env` gets
  `export ENV_DIR=...`.
- **What a job may assume**, in setup and run: `ENV_DIR` (the environment; read-only by
  convention once `READY`), `ENV_PLATFORM`, `UV_PROJECT_ENVIRONMENT=$ENV_DIR/venv` (unless the job
  sets its own: a plain `uv sync --frozen` in setup builds into the store),
  `UV_PYTHON_INSTALL_DIR=$ENV_DIR/python` (a uv-managed interpreter lives inside the environment,
  so a restored copy has it), `UV_CACHE_DIR=<host root>/cache/uv` (one uv cache per host for
  every recipe, unless the host's `uv_cache_dir` or the job sets one; existing caches are not
  moved), and in the run `UV_NO_SYNC=1` (`uv run` uses the environment as built, never syncs it).
- **Refused:** a recipe with `private_git` (use `packages`, [below](#private-packages)); `inputs` without a recipe; a missing input
  file; a recipe name that is not a plain lower-case name.
- **A recipe beside a container** (the 5090's images are thin bases: football-scans' `embed`
  image is ubuntu, poppler and uv, and each setup builds its venv on top). The environment is
  built and used inside the image: the driver keys and locks it on the host, a build runs
  `setup.sh` in the job's container (`podman run ... bash setup.sh`, `driver.container_setup`),
  and the run's container skips setup. `<root>/envs` is under the host root the container already
  mounts at the same path (`-v <root>:<root>`; a store outside the root gets its own mount), and
  the container gets `ENV_DIR`, `ENV_PLATFORM`, `UV_PROJECT_ENVIRONMENT`,
  `UV_PYTHON_INSTALL_DIR`, `UV_CACHE_DIR` and `UV_NO_SYNC` (`-e`). Inside a container the
  platform tag is the host's GPU part plus the image reference the launcher submits,
  `<cuda<driver>-sm<cap> | cpu>+<image>`: the image owns the OS and the interpreter, so the host's
  `<os>-py<M.m>` is left out (it named the host's Python, not the venv's). For a `{"build": ...}` image that
  is `localhost/<repo>-<file>:<12 hex of the Containerfile>`, so a changed Containerfile is a new
  environment (a named image is taken by its reference: pin a tag or digest). Lock, `READY`,
  `last_used` and `clean --envs` are unchanged. A setup whose image already carries the tool
  links it into `$ENV_DIR/bin` rather than building it. A container with no recipe runs setup in
  every container, as before. A host without containers (Colab, ssh) refuses the job: give the
  spec `container: false` there and let the recipe build the environment.
- Jobs without `recipe` run exactly as before (`SETUP_OK` in the run folder).

**The Drive tier, for hosts that forget** (Colab). Host setting `env_cache`: `"gdrive"` is
`<gdrive_mount>/projects/<repo>/cache/envs` on a host with a Drive mount (Colab:
`/content/drive/MyDrive/projects/<repo>/cache/envs`), else `rclone:<rclone_remote>:projects/<repo>/cache/envs`
(the rclone path is the same interface, untested on a host: RunPod and Vast are off);
an absolute path is a mounted folder. Absent: no tier (the 5090 is persistent and omits it).
Both go through `vibes_store.drive` (the one Drive module, `packages/store/docs/drive.md`),
staged on the host as `vibes_drive.py` beside the two env helpers.

- On a miss the driver waits for the mount (`env_cache_wait_s`, default 120 s, the way
  football-scans' `media_guides_run.sh` waits); no mount (or no `zstd`) is a `WARNING` line and
  the build goes on, with `WARNING: no Drive tier on this host: <name> built, not saved`.
- Restore: `<recipe>-<key>.json` (`name`, `bytes`, `sha256`, `platform`, `built_at`, `last_used`)
  then `<recipe>-<key>.tar.zst`, copied to the host, size and sha256 checked, unpacked beside the
  store and renamed in; its `last_used` on Drive is rewritten. A copy for another platform is a
  miss; a sha or size mismatch deletes the Drive entry and builds (the save then replaces it).
- Save, after a build, only when the tier lacks the entry: the archive, then the `.json` (the
  commit), each written to a temporary name and renamed.
- **Same absolute path, not `--relocatable`.** An environment restores only at the path it was
  built at: every host builds under its own `<root>/envs` (Colab's root is `/content/gpu-jobs`
  on every session), and the store path is part of the key, so two hosts with different roots
  never share an entry. `uv venv --relocatable` fixes only the venv's scripts; the interpreter
  path, `.pth` files, compiled extensions and non-Python builds still hold absolute paths.

**Eviction** (`clean --envs`, also part of `clean --older-than` and the after-job pass): per
recipe keep the newest `env_keep` (2) keys by last use; drop any unused past `env_retention`
(`14d`); drop a build that never finished; never one whose lock a run holds or that a run with no
`DONE` names in its `job.env`; `--dry-run` lists. On the tier the same rule, plus
`env_cache_budget_gib` (least recently used first, never the environment just saved); stray
temporary files a day old go. Evictions are logged like run deletions
(`removing environment <path>: <why>`). Eviction on the tier also runs after each save.

Host settings (`hosts.json`): `env_cache`, `env_cache_wait_s`, `env_cache_budget_gib`,
`env_keep`, `env_retention`.

## Private packages

Hosts have no GitHub credential, by design, so a private package (a git source in the repo's
`uv.lock`) cannot be fetched there. A job names the ones it needs (ticket
`261218-standards-scheduler-private-packages`; `wheels.py`):

```json
"environment": {"recipe": "embed", "packages": ["vibes-store"]}
```

- **Built on the Mac, at the locked commit.** At `run`, after preflight and before the uploads,
  each named package and every private package it depends on in the lock (`vibes-scheduler`
  brings `vibes-store`) is built as a wheel: `git fetch --depth 1 <remote> <commit>` (the Mac's
  credential) into a temporary folder, then `uv build --wheel <subdirectory>`. Wheels are cached
  by name and commit in `<state>/wheels/<name>-<commit 12>/`, so a pin builds once; a failed
  build stops the run with the tool's last lines and keeps nothing.
- **Uploaded with the job** to `<run>/wheels/`: the wheels and `requirements-private.txt`
  pinning each to its locked version, with its commit as a comment (staged in
  `<state>/wheels/jobs/<job>/`).
- **What setup gets** (in `job.env`, so the host venv, a recipe's container build and Colab all
  see it): `UV_FIND_LINKS=<run>/wheels` and `UV_CONSTRAINT=<run>/wheels/requirements-private.txt`. A plain
  `uv pip install vibes-store` installs the shipped wheel at the locked version. A
  `uv sync --frozen` of a lock with git sources still reaches for git: install private packages
  with `uv pip install`, with `--no-config` when it runs inside the repo: git `override-dependencies` in
  `pyproject.toml` win over the wheels otherwise (a job setting its own `UV_FIND_LINKS` or `UV_CONSTRAINT` is overridden).
- **Keyed.** With a recipe, the wheels' file names (which carry versions) and their locked
  commits join the recipe digest (`envs.recipe_digest`), so a version or commit bump builds a new
  environment and an unchanged lock reuses the ready one. With no recipe, the pin file's name
  matches the driver's `SETUP_KEY` (`requirements*.txt`), so setup runs again when a pin moves;
  in a container with no recipe setup runs every time anyway. The wheels are uploaded either
  way (they are small).
- **Refused:** a name not in `uv.lock`; a name whose lock entry is not a git source (a registry
  package installs on the host as it is).
- This replaces `environment.private_git` (deprecated, still working: agent forwarding into a
  setup Slurm job, no container, no recipe; [environment.md](environment.md)), container images
  baked with private source, and per-repo shipping of installed packages.
