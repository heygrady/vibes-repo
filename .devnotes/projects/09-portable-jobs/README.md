# 09: portable jobs, one contract between a job and its host

Track: [standards](../../tracks/standards.md). Ticket:
[261221-scheduler-portable-jobs](../../tickets/open/261221-scheduler-portable-jobs.md). Status: **phase 1 released in scheduler 0.28.0;
phases 3 and 4 built 2026-12-21 on `feat/scheduler-local-host`, in review; phase 2 waits for a GPU and
a quiet tecmo; 5 and 6 not approved. Tiers and RunPod as a host kind built 2026-12-25, not run for real.**
The contract as built is the package's `docs/portable-jobs.md`; this page is the plan. Continues the contract in
[05, job-contract.md](../05-vibes-scheduler/job-contract.md) (2026-11-08), written before Google
Drive became the home of job data. Lists of jobs to convert, keep and delete:
[migration.md](migration.md).

The owner, 2026-12-21:

> Our jobs should be able to use a standard suite of resources and not really care much about
> tailscale, vs local mac vs colab. Those all have quirks and jobs do need to adapt to that and
> maybe some hardware restrictions make adapting impracticle, impossible or inadvisable. But most
> jobs could run anywhere [...] We need a job host adapter or something like it so that we have a
> simple contract for our hosts and moving jobs between supported hosts is easy.

Method: files read on the Mac. No job, server, ssh or cloud call was made. **[V]** means verified by
reading the code or file, or by a local check; **[I]** means inferred and still to prove.

## The answer

Extend `vibes-scheduler`. No new package and no new layer:

1. **The job says what it needs**, in the `host` block it already has, plus four new fields.
2. **The host says what it has**, in `hosts.json`, where two of the numbers already sit unread.
3. **The scheduler matches them before anything is sent**: run, adapt, or refuse with the reason.
4. **Data goes through the `drive` section**, which shipped today, on every host.
5. **This Mac becomes a host** (`kind: local`), for small runs.
6. **New jobs come from a template** with a small shared script library, not from the last job.

Then live jobs convert family by family. Old one-off jobs are deleted, not converted.

## The problem, with evidence

- **The scheduler never compared a job with a host** (until phase 1). `gpu_gib` and `ram_gib` were in `hosts.json`
  and nothing read them. Only free disk was checked. A job's `plan.machine` and `plan.gpu` are prose.
  [V] `packages/scheduler/src/vibes_scheduler/{repo,host}.py`
- **So one job becomes one spec per host.** Media-guide OCR has three near-identical specs for one
  script (`media-guides-paddle18`, `-3090-paddle18`, `-5090-paddle18`), differing in worker count,
  GPU memory and how data moves. [V] `football-scans/tools/rented-gpu/jobs/`
- **Drive was done by hand.** `card_join_score_drive_run.sh` waits for Colab's mount path, copies,
  prefetches and marks in about 90 lines. The `drive` section now does that work. [V]
- **Scripts repeat what the host already does.** Of 167 scripts, 81 set `HF_HOME`, 54 call
  `nvidia-smi` and 30 set `UV_CACHE_DIR`, although the scheduler supplies the caches and `host-core`
  samples the GPU. 41 football-scans scripts write a `PYTHONPATH` by hand. [V, text count]
- **The host-path problem is smaller than it looks.** `/workspace` is rewritten to the host's root in
  specs and shell scripts. Only 5 scripts name a real 5090 path, all tecmo pipelines. The rewrite
  does not reach Python files or nested spec files. [V] `driver.py`
- **We have built the same thing three times.** Three ways to drain a queue: the scheduler's
  `queue`, football-scans' scoring lease (`rented_gpu/scoring/`, 1,082 lines) and its self-requeuing
  scripts (`background_queue`, `paddle18_queue`, `chain.py`). Two receipt formats: `drive` and the
  lease. [V]
- **Project 05 promised this.** Its `local` target was never built, and rig-core still answers
  `queue:<class>` with "the job scheduler is not built yet". [V] `rig_core/shell.py`

## Job shapes

Scoring, training, serving, mining and processing name the purpose, not what the host must do.
The sampled jobs reduce to three portable shapes and one that is not:

| Shape | What it needs | Real jobs read |
| --- | --- | --- |
| **Parts**: many independent results | inputs, parts with a marker, skip what is done | card-join-score, embed-blocks, scoring lease, media-guides-paddle18, media-guide-claims, media-guide-reading-v4 |
| **One result**: a model or a build | inputs, a checkpoint, one version folder | card-join-train, splitter-package-worker, region-v23-train |
| **Serve**: up until stopped | weights, port, health, a way to reach it | serve-core's qwen-serve and muse-serve, qwen-serve-colab |
| **Pinned pipeline**: many steps over large state on the host | a code snapshot, 40 GB RAM, state outside the run | stage-path, ratings-path |

- **Label mining is not a shape.** It is a parts job on the CPU that needs a **model endpoint**, not a
  GPU. Today that is a hard-coded `127.0.0.1:8080` on the 5090, or a loop on the Mac.
- **A queue is not a shape either.** It is a parts job whose list grows. Keep `queue` as it is.
- "One result" is a parts job with one part (`drive.as: version`), so the first two share one path.

## What every job keeps solving

"Ways" counts the distinct solutions found while reading, not every variant.

| Need | Ways | Today | Under the contract |
| --- | --- | --- | --- |
| Inputs | 5 | Mac upload, `assets`, `drive.reads`, mount by hand, rclone by hand | `drive.reads`; `assets` for large shared sets; uploads for code only |
| Outputs | 4 | pull to Mac, `drive`, scoring lease, push by hand | `drive.writes` |
| Scratch | 3 | run folder, `/workspace/...`, `$HOME/gpu-jobs` | `$SCRATCH`, inside the run folder |
| Environment | 4 | recipe, own `uv venv`, container, `.venv/site-packages` upload | recipe with `packages`; container only for system libraries |
| Weights | 3 | HF cache, Drive, `assets` | Drive for ours, HF cache for public ones |
| Secrets | 3 | login on the host, uploaded key file, ssh agent forwarding | login on the host only |
| GPU and memory facts | 3 | constants in the spec, `nvidia-smi`, `host-core` | `$JOB_*` from the host entry |
| Resume | 4 | `DONE`, `receipt.json`, lease index, own state folder | `$DRIVE_DONE`; a checkpoint for one-result jobs |
| Progress, health | 3 | `host-core`, own `nvidia-smi` loop, log tail | `host-core`, started by the scheduler |
| Stop, time limit | 2 | `max_hours` with TERM, own guards | `max_hours`; finished parts are still filed |
| Cost | 2 | Colab auto-stop, owner ends the pod | same; `where` shows if a host spends money |
| Cleanup | 3 | `clean` after a receipt, retention, by hand | `clean` after a receipt |

## The contract

### What a job declares

The existing `host` block (`gpus`, `cpus`, `mem_gb`, `container`) and `plan.disk_gib` stay. New fields:

| Field | Meaning | When missing |
| --- | --- | --- |
| `host.gpu` | `none`, `any` (CUDA or Apple's MPS) or `cuda` | `cuda` if `gpus` is 1 or more, else `none` |
| `host.gpu_gib` | GPU memory it needs | not checked |
| `host.endpoint` | a model server by name, such as `qwen4` | none |
| `not_on` | `{host or kind: reason}` for a limit no number expresses | runs anywhere that fits |

The defaults mean every old spec keeps working and none moves to a Mac by accident.

### What a host declares (`hosts.json`)

Already there: `kind`, `root`, `gpu_gib`, `ram_gib`, `rclone_remote`, `gdrive_mount`, `min_free_gib`.
New: `accelerator` (`cuda`, `mps`, `none`), `cpus`, `containers` (true or false), `endpoints`
(`{"qwen4": "http://..."}`) and `spends` (true for Colab and pods). Each kind supplies defaults.

### What the scheduler decides

- **Refuses, naming the gap:** no CUDA, too little GPU memory, RAM or disk, a container where there is
  none, no Drive login, an unknown endpoint, or a `not_on` entry (it prints the reason). A fact the
  host entry does not declare is shown as unknown and never refuses.
- **Holds RAM to what is enforced.** Slurm enforces `mem_gb`, so there the request must fit. Colab and
  ssh hosts enforce nothing, so there the planned peak (`plan.memory_gib`) must fit and a larger
  request is a note. Found in phase 1: `media-guides-paddle18` asks 80 GB on a 52 GB L4, plans 40, and
  has 52 good runs. Refusing the request would have stopped live OCR.
- **Adapts without asking:** paths, the Drive route, caches, the environment built for that platform,
  the device name, detached launch or Slurm.
- **Never chooses the host.** The person or agent does. `vibes-scheduler where JOB.json` lists every
  host as `fits` or `no: <reason>`, from the files alone, with no connection made.

### What a job may assume

Only these, set on every host: `$JOB_DIR`, `$JOB_OUT_DIR`, `$SCRATCH`, `$DRIVE_IN_<NAME>`, `$DRIVE_DONE`,
`$ENV_DIR`, `$JOB_PYTHON`, `$HF_HOME`, `$JOB_DEVICE` (`cuda`, `mps`, `cpu`), `$JOB_GPU_GIB`,
`$JOB_CPUS`, `$JOB_MEM_GB`, `$JOB_ENDPOINT` and `$JOB_LIB` (phase 4). `/workspace`
keeps working for old jobs. A value nobody knows is not set. It is `$JOB_OUT_DIR`, not `$OUT_DIR`:
`marker_run.sh` already reads `$OUT_DIR` with a default, so setting it would have changed seven old
specs.

### Example: card-join scoring

```json
{
  "name": "card-join-score-${FILL}-${RUN}",
  "max_hours": "${HOURS:-3}",
  "environment": {"recipe": "card-join"},
  "run_script": "tools/rented-gpu/jobs/card_join_score.sh",
  "outputs_dir": "/workspace/job/out",
  "drive": {
    "reads": {"model": "card-join/models/${STEP}", "cards": "card-join/fill/${FILL}"},
    "writes": "card-join/scores",
    "run": "${FILL}-${RUN}"
  },
  "env": {"FILL": "${FILL}", "POOL_MAX": "0"},
  "host": {"gpus": 1, "gpu": "any", "gpu_gib": 6, "cpus": 4, "mem_gb": "${MEM:-40}"},
  "plan": {"memory_gib": 12, "disk_gib": 10},
  "modes": {"smoke": {"max_hours": 0.75, "env": {"POOL_MAX": "300"}, "host": {"mem_gb": 12}}}
}
```

```bash
#!/bin/bash
set -euo pipefail
. "$JOB_LIB"                       # part_done, part_open, part_close
part_done "$FILL" && exit 0
out=$(part_open "$FILL")
"$JOB_PYTHON" -m tecmo_card_join_model.features.train score \
  --model "$DRIVE_IN_MODEL" --pool "$DRIVE_IN_CARDS/cards.jsonl.zst" \
  --out "$out/scores.jsonl" --max-length 512 --pool-max "$POOL_MAX" --fast
part_close "$FILL"                 # writes DONE last; the scheduler files the part
```

It is a sketch: code upload and authorization fields are left out, and the memory numbers must be
measured. The name ends in `drive.run` on purpose (see Trust, below).

### The adapter: name the seam that exists

`ssh.Remote` (`argv`, `run`, `send`) is already the transport, and `ColabRemote` already subclasses it.
Launch, state and stop are instead `is_colab` / `is_ssh` / `is_detached` branches, about 35 of them in
a dozen modules. [V] Phase 3 gathered the launch, state and stop branches in `control.py`; the rest stay
until touched:

| Part | Methods |
| --- | --- |
| Transport | `run`, `send`, copy files |
| Job | `launch`, `state`, `stop` |
| Session | `open`, `close` (nothing to do except on Colab) |
| Facts | the `hosts.json` entry |

A separate layer above the scheduler was considered and rejected: it would repeat trust, retention,
environments and Drive, and every job would then have two contracts.

### Trust

Two faults in the trust key matter once jobs move. [V] `trustkey.py`, `host.py`

- It includes the job's name after values are filled in. A name with `${RUN}` is a new key each run, so
  the ladder starts over and gets skipped. Keeping the run out of the name, as this plan first said, is
  worse: a second `RUN` finds the first one finished and does nothing. Built: for a `drive` job whose
  name ends in `drive.run`, the key leaves the run out.
- It does not include the machine. A smoke on the 5090 clears a full run on a Mac or L4. Fix: keep the
  key, but ask for one smoke on each new host **kind and accelerator**; no second burn-in.

## Hosts

| | This Mac | 5090 | Colab | Rented pod (3090) |
| --- | --- | --- | --- | --- |
| Kind | `local` (new) | `slurm` | `colab` | `ssh` |
| GPU | MPS, memory shared with the system | CUDA, 32 GiB | CUDA: L4 24, A100 40, G4 96, H100 80 GiB | CUDA, 24 GiB |
| RAM | 24 GiB, 6 kept back | 56 GiB, Slurm offers 52 | 52 to 80 GiB | 62 GiB |
| Containers | no | Podman | no | no |
| Limits enforced | no; checked at launch | by Slurm | time only | time only |
| Drive | own rclone login | own rclone login | mount the owner approves each session | own login, none set for `drive` jobs |
| Adapts by itself | paths, caches, arm64 environment, device | paths, caches, queue | paths, environment from the Drive cache, session start | paths, caches, one job at a time |
| Must be declared | `gpu: any`, small memory | nothing | nothing; resume matters because sessions die | nothing |
| Refused | CUDA, containers, jobs over the memory budget | jobs over 32 GiB GPU | containers, tailnet endpoints | containers, `drive` until it has a login |

Specific traps:

- **macOS** has no `setsid`, `flock` or `nproc`, and its bash is 3.2, where an empty array under
  `set -u` is an error. [V, checked here] Several `df`, `find`, `du` and `cp` flags the scheduler uses
  are GNU only. [I] The library and templates must run on bash 3.2.
- **The Mac's Drive login is rooted at the football-scans folder**, the 5090's at My Drive. The scheduler
  would build a nested duplicate `projects/<repo>` from the Mac. Built: `drive_root` in the host entry,
  and a refusal when the login cannot reach the folder. [V with stub remotes]
- **Containers on Colab and pods are refused** since phase 1. Before, the docs said Colab ignored them,
  but the driver called `podman`, which is not there. No recorded run used one. [V]
- **The Colab mount with a `drive` section is unproven.** The first proof covers it.

### Jobs that should not be portable

| Job | Why |
| --- | --- |
| stage-path, ratings-path | large state on the 5090, 40 GB RAM, pinned snapshots. Revisit after tecmo's `261220-drive-home-*` tickets |
| stage-code-snapshot | it maintains the 5090 |
| Paddle OCR on the Mac | its GPU servers are CUDA only; it should move freely between CUDA hosts |
| Qwen4 and Muse serving on the Mac, an L4 or a 3090 | about 23 GiB of weights before context; serve-core's profiles decide |
| Jobs that need a system library from a container | 5090 only, until the library comes from the recipe |
| Steps that publish | they belong to a ceremony |

## serve-core and rig-core

- **serve-core keeps** models, engines, profiles, the port, the one-model check and the GPU reservation.
  **It shares** the machine: `recipe.HOSTS` repeats ssh target, root, HF cache and scheduler type, and
  `host.py` runs `squeue` itself. Read those from `hosts.json` and the scheduler. Its serving facts
  (compute capability, engines, `v1`) stay as rows keyed by host name.
- **rig-core keeps** quota, workers, labels and answers. **It shares** the endpoint: a mining job
  declares `host.endpoint` and gets `$JOB_ENDPOINT`. Hosted reviewers (Claude, Codex) stay on the Mac,
  where the logins are. Its hard-coded `LAUNCHER_REPO = "tecmo-super-bowl"` goes.
- **host-core keeps** progress, sampling and the job doctor, and gives `local` its memory check
  (`host_core.headroom`).

## Stopping the copying

- `vibes-scheduler new parts|result NAME` writes one spec and one script of about 10 lines, as above.
  serve-core already renders serve jobs.
- `$JOB_LIB`, staged by the scheduler: `part_done`, `part_open`, `part_close`. About 30 lines of shell.
- The launch check refuses only what would fail on the chosen host. `vibes-scheduler doctor` gives two
  warnings (it reads specs, scripts and the hosts file; `repo-doctor` reads none of them): a job that uploads a credential, and a job with a `drive` section
  whose script also names a Drive path or a host's home. No style rules and no duplicate detector.

## Changes by package

| Package | Change |
| --- | --- |
| `vibes-repo/packages/scheduler` | the four job fields, host facts, `where`, refusals, `local` kind, `new`, `$JOB_LIB`, per-host smoke |
| `vibes-repo/packages/store` | a Drive root per host, if `from_spec` cannot already take one |
| `vibes-repo/skills/google-drive` | point to the template; drop the by-hand recipes as jobs move |
| `vibes-model/packages/serve-core` | read machine facts from the scheduler |
| `vibes-model/packages/rig-core` | endpoint from the environment; Drive as a source for `assets push` |
| Consumer repos | pin bumps, host entries, converted jobs, deletions |

## Phases

Size: S is a few files, M one package area, L several packages or repos.

| # | Phase | Done when | Size |
| --- | --- | --- | --- |
| 1 | **Match (released, 0.28.0).** Job fields, host facts, `where`, clean refusals, `$JOB_*` | `where` is right for ten named live jobs on every host; no old spec changes behaviour | M |
| 2 | **First proof.** Card-join scoring on the `drive` section, 5090 and Colab L4 | the proof below passes; the old spec and script are deleted | M |
| 3 | **This Mac (built, in review).** `local` kind, seam gathered, memory check, Drive root | the same files pass on the Mac; a too-big job is refused | M |
| 4 | **Template (built, in review).** `new`, `$JOB_LIB`, two doctor findings | the next real job starts from `new` and runs on two hosts | S |
| 5 | **Live families**, one at a time ([migration.md](migration.md)) | OCR is one spec for three hosts; reading and claims use Drive; no job uploads a key; dead specs and launchers are gone | L |
| 6 | **serve-core, rig-core** | one host table; a mining job runs on the 5090 and the Mac by endpoint name | M |

Phases 1 to 4 are the value. Stop after 4 if the live families do not need more.

Phases 3 and 4 were proved here with a throwaway repo, tiny CPU jobs and stub Drive remotes. Not yet
proved: a real job on the Mac's GPU, the real Drive login from a `local` run, and the template on a
second host. Their done-when stays open until then.

## The first proof

**Card-join scoring is the right job, but it cannot run unchanged.** [V]

- The spec writes to Colab's mount path. On the 5090 it would wait for the mount and exit 3.
- Setup requires `nvidia-smi` and asserts CUDA, so it stops on a Mac.
- The model code does run on a Mac: `tecmo_cross_encoder/device.py` picks CUDA, MPS or CPU. Large fills
  (up to 2.3 GB) take hours on an L4, so the Mac gets the smallest fill or a 300-pool smoke.

The proof, using a fill already scored:

1. Pack the fill and put it on Drive with checkpoint `loop-s06` (tecmo ticket
   `261221-card-join-fills-packed-and-on-drive`).
2. Run the same spec and script, by hash, on the 5090, then an L4, with the Mac disconnected after
   submit. Phase 3 repeats it on the Mac.
3. Pass: a receipt on Drive from each host, the same cases, the same top answer in every case, and
   probabilities within a tolerance set from the 5090 against the L4 before the Mac runs. Bytes will
   differ between devices. A comparable football-scans scoring run on Mac and L4 differed by at most 3e-4.
4. Stop one run midway and rerun it: no half part is ever marked done on Drive, and the rerun finishes.
   One fill is one part here, so skipping finished parts is proved later, by the OCR family.

It waits for the live card-join batch to end and for tecmo's pin to move from 0.25.2, both held on
purpose today. **Fallback** if tecmo stays busy: football-scans block-type scoring over one guide,
which has already run on this Mac and an L4 through the scoring lease.

## Publishing boundary

The proposal: a job files a finished candidate on Drive with a receipt, and a separate ceremony
publishes it. **It fits most releases and should be the rule.** Where it fails today:

| Release | Fit |
| --- | --- |
| GitHub tags and Packages | fits; CI publishes on merge |
| Models and label sets to Hugging Face | the boundary fits, but rig-core pushes from the archive disk, only on the Mac. It needs Drive as a source, or the Mac stays a relay for releases |
| football-scans documents | fits, with the same archive-disk gap |
| stock-vibes market data (R2, Neon) | `publish` writes a candidate line itself, so a job doing it holds write credentials. Run `publish` as the ceremony; allow a named exception only if a host-side data pull is needed |
| Products read straight from Drive (guide OCR pages, scores) | no ceremony: the receipt is the release. Fine for internal products; readers must require the receipt |

Reading private weights needs a read-only Hugging Face token on the host. That is not a publishing
credential, and the owner has allowed it on Colab.

## Risks

- **Live work.** Other sessions run card-join and OCR now. Convert between runs, with their session told.
- **The Mac fills up.** 24 GiB RAM and 26 GiB of free disk today. Refuse by default; never the default host.
- **Drifting numbers.** Different devices give slightly different scores. Keep one product version on
  one accelerator type where a threshold is tight, and record the device in the receipt.
- **Wrong needs.** A guessed memory figure refuses good jobs. Take numbers from recorded telemetry.
- **Two contracts for a while.** The scoring lease stays until its models retrain; no new job uses it.

## Decisions for the owner

| # | Question | Recommendation |
| --- | --- | --- |
| 1 | May this Mac be a job host? | Yes, for small runs named explicitly. The 5090 stays the default |
| 2 | Is "same answers within a tolerance" enough across devices? | Yes. Identical bytes are not achievable |
| 3 | One smoke per new host kind, instead of the whole ladder again? | Yes |
| 4 | Delete the one-off specs and old launchers in [migration.md](migration.md)? | Yes, after a check for callers; git keeps them |
| 5 | May a rented pod get its own Drive login? | Yes, asked each time a pod is booked and removed when it ends |
| 6 | Stop uploading the Drive reader key? Two live OCR specs send it from the Mac, each approved by you, against the rule that credentials are never copied | Yes, as OCR moves to `drive`; no new job may |
| 7 | Which queue survives? | The scheduler's. Freeze the scoring lease and retire it as models retrain |
| 8 | May model releases push from Drive instead of the archive disk? | Yes, as a separate rig-core ticket |
