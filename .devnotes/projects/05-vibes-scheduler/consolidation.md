# Phase 2a: consolidating the launcher (survey, comparison, plan)

Owner, 2026-11-16: "Yes. Please fix" (two users now), and "the per-repo jobs should stay in the
repo and the tools for scheduling jobs is what's being moved to the shared vibes-repo". Method:
the `consolidate-domain` skill. **Domain:** run this job file on that worker host with the owner's
rules enforced, and bring its outputs home verified. Not: what a job computes, which machine to
pick, where an asset's record lives. Stage 1 (this file, `packages/scheduler`) touches neither
consumer; stage 2 moves them.

## Implementations found (4 copies, 2 repos)

| Where | What it is | Verdict |
| --- | --- | --- |
| football-scans `gpu_host.py` (500), `assets.py` (309), `job_spec.py`, `job_values.py`, `gpu_pull_record.py`, `backfill_yield.py` | the newer launcher: checkpoint rule, held, assets by version, `--resume`, `--nice`, `--no-follow`, `pull`, page pulls, top files, yield | **reference** |
| football-scans `rented_gpu.py` (988) | the transfer helpers (State, ssh, upload, pull_dir, pull_pages, sync_outputs) plus the RunPod pod lifecycle | helpers move; pod path dead |
| tecmo `gpu_host.py` (409), `rented_gpu.py` (1016) | the older fork of the above | strict subset, plus the two features below |
| tecmo `fs_host.py` (72) | stop-gap: loads football-scans' modules and rebinds `REPO`, `STATE_DIR`, `host_conf`, `ASSET_HOME`, `assets.REPO`, `assets.REGISTRY` at run time | deleted at stage 2; its rebinding is what `Repo` parameterises |

## Behaviors compared (no shared sample needed: the copies are line-for-line cousins; `diff` is the sample)

| Behavior | football-scans | tecmo | Decision |
| --- | --- | --- | --- |
| upload | tar stream only; `optional` paths; no silent drops | big files as parallel sha256-checked 256 MB parts (a tar unpack wrote no mtime, so a watchdog read a 40-minute upload as a stall); no `optional` | **both**: parts for files over `chunk_mb`, `optional` and no-silent-drop kept. Changes football-scans: a big file now goes as parts |
| `pull_dir` | temp folder in the system temp, `copytree`, re-verify at destination | temp beside the destination, rename into place (a pull bound for Archive never lands on the internal disk, 15 GiB floor) | **tecmo's**. Changes football-scans: no second hash pass at the destination; the temp folder no longer sits on the internal disk |
| `pull_dir` unchanged copy | kept only when the manifest equals the host's | kept whenever `.verified` exists (a smoke's copy could stand in for the full run) | **football-scans'** (the manifest check) |
| `sync_outputs` | `final=` pass pulls unmarked folders (723 pages once lost to a marker bug); returns None | no final pass; returns the failure count | **both**: `final`, and the failure count |
| ssh target | `ssh` in `hosts.json` | `user` plus `environment`, machine named in `vibes.json` (one place a machine is named) | **both** as declared host forms |
| `download_to` | `repo / download_to` (absolute allowed; 22 of 119 football-scans job files use one, and 10 more start with a `${INPUTS}` variable) | repo-relative, absolute refused, archive link through a repo helper | **option**: warn by default, refuse with `relativeDownloads` (tecmo sets it), resolver hook for the helper. The owner's portability rule says refuse; football-scans' 22 jobs need fixing first |
| assets, checkpoint, held, resume, nice, no-follow, pull, yield, top files | present | absent | football-scans' |
| image tag | `localhost/football-scans-*` | `localhost/tecmo-*` | `name` in `scheduler.json` |
| state folder | `.local/rented-gpu` | `.local/rented-gpu` | `state` in `scheduler.json`; both keep it |

Disagreement found and decided: none was a bug in one copy; each had improved a different layer
(football-scans the job rules, tecmo the transfers). That is the finding: the fork cost real work
in both directions.

## Classification

| Piece | Kind | Goes to |
| --- | --- | --- |
| connect (ssh opts, `Remote`), `State` | machinery | package `ssh` |
| environment build and reuse (`SETUP_OK`, container image build once by content) | machinery | `driver`; the private-git build is new, `environment` |
| submit: driver script, `sbatch` request, path rewrite, job.env | machinery | `driver`, `host` |
| watch: follow, reattach, detach | machinery | `commands` |
| pull and verify (`pull_dir`, `pull_pages`, `sync_outputs`, `pull_top_files`) | machinery | `pull` |
| upload | machinery | `transfer` |
| asset manifest, push, verify, status | machinery | `assets` |
| the pull folder's lease record (`gpu_pull_record`) | machinery with a repo's policy | `pull.write_asset_record`, from `pullRecord` |
| checkpoint, held, resume rules; `$ASSET_*` env | machinery (owner rules) | `spec` |
| resource plan fields, booking lines | machinery (owner rules; new) | `spec.plan_problems`, `booking` |
| `${KEY:-default}` substitution (`job_values`) | machinery | `values` |
| cooperative yield (`backfill_yield`) | mechanism is machinery, the chunk prefix and folder are the repo's | `commands.signal_yield`, from `yield` |
| fs `hosts.json`, `assets.json`; tecmo `hosts.json`, `assets.json` | repo-specific data | stay |
| all `jobs/*.json` and scripts (119 and 70+ in fs; tecmo's `jobs/`) | repo-specific | stay |
| `marker_queue.py`, `rescan.py`, `continuation_v14_driver.py`, `continuation_v15_driver.py`, `bakeoff.py`, `embed_*.py`, `gpu_pull`-using drivers | repo-specific, built on the launcher | stay; their `gpu_host.py` subprocess call changes |
| `containers/*.Containerfile` | repo-specific | stay |
| tecmo `job_paths.py` | repo-specific policy | stays as the `downloadResolver` |
| tecmo `plan_batch.py` | pod-era batch planner | stays (repo-specific, not scheduling) |
| the "every job file declares its checkpoint" test (fs `test_job_spec.py`) | the repo's test of its own files | stays, calls `vibes_scheduler.spec` |

## Dead code (RunPod is disabled; owner 2026-11-05, "Stop using runpod")

- `rented_gpu.py` pod path, in both repos: `http`, `gql`, `quote`, `registries`, `create_pod`,
  `wait_ssh`, `start_watchdog`, `launch`, `monitor`, `cmd_run`, `cmd_down`, `cmd_bill`,
  `cmd_registry`, `pod_info`, `terminate`, `billing`, the pod `DRIVER`, `ssh_key`.
- `pod_watchdog.py`, both repos; football-scans `image/Dockerfile` (the pod image).
- Pod-era job fields (`gpu`, `max_cost_usd`, `fallback_gpus`, `registry`, `min_vcpu`) in job
  files: ignored by the launcher already; the package does not read them.
- tecmo `fs_host.py` and `gpu_host.py`, `rented_gpu.py` themselves, after stage 2.
- Not ported: the RunPod lifecycle. Phase 3 (a `cloud` target on the same spec) is the roadmap's
  place for it, built on the spec, not on this code; git history keeps the old one.

## S-2 result

SSH agent forwarding works through the owner's host (WSL2, Tailscale); see the package's
`docs/environment.md`. Implemented for the environment-build step only; the source-archive asset
`tecmo-pinned-sources` is not kept.

## Stage 2 plan (do not start; live jobs are using the current launchers)

Order: vibes-repo release of the package first (ceremony, by the lead); then football-scans, then
tecmo, each on its hot branch in small green passes; link while developing, pin after release.

football-scans (`tools/rented-gpu`):
1. Add `scheduler.json` (`hosts`, `assets`, `state: .local/rented-gpu`, `name: football-scans`,
   `pullRecord: {workRoot: .local/work/gpu-host}`, `yield: {prefix: marker-parity-, shared:
   shared/marker-parity/out/marker}`). Change `assets.json` `layer-package` to
   `layout: family, familyStrip: "-r\\d+$"` and its `source` to the layers root.
2. Add `vibes-scheduler` to `tools/rented-gpu/pyproject.toml` (link, then pin).
3. Delete `gpu_host.py`, `assets.py`, `job_spec.py`, `job_values.py`, `gpu_pull_record.py`,
   `backfill_yield.py`, `rented_gpu.py`, `pod_watchdog.py`, `image/Dockerfile`, and their tests
   (`test_gpu_host`, `test_assets`, `test_job_spec` machinery cases, `test_job_values`,
   `test_job_env`, `test_pull_pages`, `test_backfill_yield`); keep the "every job file declares a
   checkpoint" test, calling `vibes_scheduler.spec`.
4. Commands that change (arguments identical): `uv run --offline python tools/rented-gpu/gpu_host.py <x>`
   becomes `uv run --offline vibes-scheduler <x>`; `.../assets.py <x>` becomes
   `vibes-scheduler assets <x>`. Callers: `marker_queue.py` (also imports `gpu_host` and `rg`: it
   uses `Repo`, `Ctx`, `commands.pull`), `rescan.py`, `continuation_v14_driver.py`,
   `continuation_v15_driver.py`, `packages/continuation-model/.../origin_transformer/pending.py`,
   `packages/best-blocks/src/best_blocks/pair.py`, the README, `docs/storage.md`, the package docs
   that quote the command, `vibes.json` notes. A one-line sweep with `rg 'gpu_host\.py|assets\.py'`.
5. Carry the three untracked block-type ablation job files (`jobs/block-type-ablation.json`,
   `block_type_ablation_run.sh`, `block_type_ablation_setup.sh`) through untouched: stage 2 edits
   no job file, so they stay as the lead left them and are committed with their own pass.
6. Fix the 22 absolute `download_to` job files, then set `relativeDownloads: true`; add the
   `plan` fields to the jobs then set `requirePlan: true` (both optional follow-ups, not blockers).
7. Proof job: `jobs/asset-smoke.json` (a short CPU/GPU smoke that reads an asset replica) on the
   5090, through `vibes-scheduler run`, booked with a `heavy busy` line first (queue is shared).

tecmo (`tools/rented-gpu`):
1. `scheduler.json` (`hosts`, `assets`, `environments: vibes.json`, `state`, `name: tecmo`,
   `pullRecord: {workRoot: .local/work/gpu-host}`, `relativeDownloads: true`, `downloadResolver`
   to a thin function over `job_paths.download_root`, or a plain path if the archive link needs
   nothing); keep `hosts.json` and `assets.json`.
2. Delete `fs_host.py`, `gpu_host.py`, `rented_gpu.py`, `pod_watchdog.py`; keep `job_paths.py`
   (the resolver) and `plan_batch.py`. Fix `deno.json` `gpu:host` to the new command; update
   `docs/core/gpu-host.md` and the primer; `scan.ts` mentions `rented_gpu.py` for a log scan only.
   Tests: `test_gpu_host.py`, `test_rented_gpu.py` retire with the code; `test_job_specs.py` stays.
3. S-2: add `"environment": {"private_git": true}` to `slates` jobs, drop the eight `uv pip install
   ... $ASSET_TECMO_PINNED_SOURCES` lines from `slates_setup.sh` and the `--no-install-package`
   skips (a plain `uv sync --locked` now works), delete the asset `tecmo-pinned-sources` from
   `assets.json` and its replica.
4. Proof job: `jobs/host-smoke.json` (or the shortest slate job) through the new command, with and
   without `private_git`.

Needs from the lead: the vibes-repo release and a go for each repo's proof job slot.

## Stage 2 status (2026-11-16, side by side)

Shape changed by the lead: both repos adopt the package next to their old launchers; deletions wait
for the lead's word. football-scans and tecmo each have a `scheduler.json` and link
`packages/scheduler` (pin by tag after the 0.1.1 release). Proofs through `vibes-scheduler run` on
the 5090: football-scans `asset-smoke` (35 s, both replicas sha-ok), tecmo `private-git-smoke`
(build job with the forwarded agent 43 s; clone of a private pinned tag; host git config empty).
tecmo's real slate (`linker-slate`, GPU setup) was queued and cancelled: its build would wait
behind three region trains for hours; the command is in the report. Bugs fixed in 0.1.1: pull of
declared outputs (`outputs`), clean by sha with an atomic record, exit code propagation (Slurm FAILED,
loud `FAILED:` lines), thread caps from cpus/workers, `requires` and upload checks before submit
(a dry run importing the entry module on the host is not small: it needs the built environment).
