---
title: "scheduler: content-keyed job environments, one per recipe, shared by every job and host (CI-style cache)"
status: open
track: standards
from: owner (2026-12-18, football-scans storage overhaul)
labels: [scheduler, disk, colab, google-drive, environments]
created: 2026-12-18
updated: 2026-12-18
links:
  - 261216-standards-scheduler-gdrive-volume.md
  - 261215-standards-scheduler-host-disk-hygiene.md
---

## Why

Owner, 2026-12-18: "Env setup is an area of waste -- cache all jobs can share or is duplicated and
never cleaned up ... Jobs should be built to use the 5090 much like it does colab ... We refined
github ci similarly as we were building some python lib for 30 minutes on every commit ... We need
that here."

Measured 2026-12-18:

- Colab: a fresh session spends about 7 minutes in setup (uv download and install of the vLLM and
  PaddleOCR venvs, the weights) before the first page (football-scans `c0401smoke`, 19:00 -> 19:07).
  Every new session pays it again; nothing is cached.
- 5090: per-run `.venv` folders hardlinked into one shared uv cache are cheap (tecmo's 7
  helmet-art venvs: 38 GB by `du` each, 6 GB unique, 1 GB on top of the 16 GB uv cache). The
  waste is elsewhere: hand-named venvs rebuilt in place with no key (`vllm18-venv`, `ocr18-venv`:
  20 GB, outside any cache), one uv cache per repo, and no eviction of venvs, uv cache or weights.
- football-scans has 30 `*_setup.sh` scripts; many build the same stack under different names.

`SETUP_KEY` (driver.py) already hashes `setup.sh` and the uploaded lock files, but only to decide
whether a *run folder* needs setup again. The environment never outlives or leaves its run.

## The model (GitHub Actions `cache`, applied to job hosts)

1. **A recipe, not a job, owns an environment.** A job spec names its environment:
   `"environment": {"recipe": "paddle18", "setup": "jobs/paddle_vl18_setup.sh", "inputs": [...]}`.
   The key is `<recipe>-<sha16>` over the setup script, the declared input files (locks, pins) and
   the host's platform tag (OS image, Python, CUDA driver major, GPU arch). Same recipe and inputs
   = same environment for every job, every run, every repo.
2. **Host env store.** Built once at `<host root>/envs/<recipe>-<key>/` (5090: persistent; Colab,
   RunPod, Vast: the VM's disk), marked `READY` when whole, read-only after. Runs point at it
   (`ENV_DIR`); they never build into the run folder. Builds use one host-wide uv cache
   (hardlink mode) so recipes share files. Two runs needing a missing key: one builds, one waits
   (a lock file next to it).
3. **Drive tier, for hosts that forget.** On a miss, restore
   `google-drive/projects/<repo>/cache/envs/<recipe>-<key>.tar.zst` (+ `.json`: bytes, sha256,
   platform tag, built-at). After a build on an ephemeral host, save it there if absent. Colab
   reads and writes through the Drive mount (acts as the owner); RunPod/Vast need rclone with the
   owner's token; the 5090 builds locally (persistent) and does not need the tier. Environments
   go to a fixed path (`/opt/envs/<recipe>-<key>`, or `uv venv --relocatable`) so a restored tar
   works.
4. **Eviction is part of the store.** Each run touches `last_used`. `clean` keeps per recipe the
   current and previous key and drops any key unused for 14 days, on the host and on Drive (the
   Drive `cache/` folder's budget, 50 GiB for football-scans); `uv cache prune` after builds; the
   host uv cache gets a budget like any cache.
5. **Assets follow the same contract** (weights, built binaries such as `llama-server-<commit>-
   <arch>`, HF snapshots `<repo>@<rev>`): content-named, a host cache shared by every job, the
   Drive tier for ephemeral hosts, the same eviction.
6. **Run folders are disposable**, as on Colab: inputs read from Drive (mount or rclone, or a
   leased checkout for hot data), outputs written back to Drive as they finish, the run folder
   deleted after the pull or past retention (`clean`, now after every job).

## Do (phases)

1. [x] Host env store + recipe keys in the scheduler: spec field, key, build-once-with-lock, `READY`,
   `ENV_DIR` for the run, `last_used`, `clean` eviction (current + previous, 14 days), status lines.
2. [x] Drive tier: restore before build, save after build, on Colab via the mount; manifest and sha
   check; budget-aware eviction on Drive. (Code and fast tests; not yet run on a real Colab.)
3. Assets (weights, binaries) through the same store.
4. Adopt: football-scans' Paddle 1.8 and Qwen (Colab first), then its 5090 setups folded into a
   handful of recipes; tecmo's after.

## Done when

- [ ] A second Colab session for the same recipe starts work in under a minute (restore, no build).
- [ ] Two jobs on the 5090 with the same recipe share one environment; a changed lock builds a new
      key; `clean` removes a key two versions old.
- [ ] Every environment and cached asset, on every host and on Drive, has a key, a `last_used`
      and an eviction rule; the docs say what a job declares and what it may assume.
- [ ] Fast tests (fake host) for the key, the lock, restore-or-build, and eviction.

## Log

- 2026-12-18: filed from the owner's direction and the measurements above (football-scans session).
- 2026-12-18: phases 1 and 2 landed on `feat/scheduler-env-cache` (`envs.py`, host helper
  `env_store.py` + `env_host.py`; docs/scheduler.md#environments). Spec `environment.recipe` +
  `inputs`; hosts.json `env_cache` (`"gdrive"`), `env_cache_wait_s`, `env_cache_budget_gib`,
  `env_keep`, `env_retention`; `clean --envs`. Same absolute path (store path in the key), not
  `--relocatable`. Open: recipe + `private_git`, a first real Colab restore (zstd on the image?),
  the rclone tier is an untested stub. Done-when items wait for phase 4 adoption.
- 2026-12-18 12:15-12:18: proved on the live Colab L4 (football-scans `env-cache-smoke`, branch
  scheduler, `env_cache: "gdrive"` on `colab-l4`): (a) cold: zstd installed by apt (Colab's image
  has none; fix 0025c878), built, saved to `projects/football-scans/cache/envs` (0.1 GiB);
  (b) local copy deleted, same recipe: restored from Drive, setup not run; (c) a changed pin: new
  key, built, saved, the tier keeps both; (d) same recipe again: `ready ... setup skipped`. Rename
  on the Drive mount works. Platform tag there: `ubuntu24.04-py3.13-cuda580-sm89`. Not yet: a
  real recipe's timing (Paddle 1.8 on a fresh session, the done-when's "under a minute").
- 2026-12-18 15:30 (football-scans): **the 0.21 container rule is wrong for how jobs use containers.** football-scans' images are thin bases (`embed.Containerfile`: ubuntu 24.04, poppler, uv; 113 of 152 job specs use it) and every setup builds its venv on top, in the shared folder; that is where the 5090's duplicate venvs come from. Dropping the recipe on container hosts sends those jobs back to hand-named venvs. Fix (next, after the Drive volume branch, same files): a recipe beside a container is built INSIDE the container into the envs root (bind-mounted like the shared folder), and the key's platform tag includes the image id, so an image rebuild is a new environment. A setup whose image already carries the tool (llama-cpp: llama-server) just links it into ENV_DIR. Colab keeps today's behaviour.
- 2026-12-18 (vibes-repo, `feat/drive-volume`): the 15:30 fix landed. A recipe beside a container
  is kept: the driver keys and locks on the host, a build runs `setup.sh` inside the job's image
  (`driver.container_setup`), the run's container skips setup and gets `ENV_DIR`, `ENV_PLATFORM`
  and the `UV_*` variables. `<root>/envs` is under the `-v <root>:<root>` mount (its own mount
  only when outside the root). Platform tag `<host tag>+<image ref>`: for a built image the ref's
  tag is the Containerfile's 12-hex content hash, so an image rebuild from a changed file is a new
  key (a podman-only rebuild of the same file is not; the 5090 builds once per tag). 0.21's
  `envs.for_host` drop rule removed; Colab unchanged. football-scans' `media_guides_qwen_setup.sh`
  links the image's llama-server into `$ENV_DIR/bin` (uncommitted there, for its session).
- 2026-12-18 17:26 (football-scans): container recipes proved on the 5090 (build, then 'setup skipped' reuse). Yellow: the platform tag's host part reads the host's Python (py3.14) while the container's venv is 3.12.16; key stays unique via the image ref, but the tag should describe the container's interpreter when a container is used.
- 2026-12-26: carried from 261215-standards-scheduler-host-disk-hygiene (closed): shared caches (uv cache, shared venvs) count somewhere in disk planning (`disk_gib`).
