# Environments: one guide per place a job can run

The classes are vibes-config's (`local`, `worker`, `cloud`, `ci`, `app`, `agent`; keys
`<class>` or `<class>:<name>`, so the 5090 is `worker:5090`). This page gives each the budget and
character a job can rely on, in the owner's terms, and what plays the part of a queue and a
guard there. The archive is not a class (nothing runs *on* it), but every job touches it, so it
has a guide too.

What Slurm and Podman do for us on the 5090, and the stand-in for each elsewhere:

| Need | 5090 (`worker:5090`) | Mac (`local`) | RunPod (`cloud`) | CI (`ci`) |
| --- | --- | --- | --- | --- |
| Queue: one job after another, in order | Slurm, one node, FIFO (every `PriorityWeight*` is 0, so `--nice` does nothing) | proposed: a file queue in `.local/queue/`, one runner, FIFO | none: one pod per job, placed on demand | GitHub's job queue |
| Concurrency guard | Slurm `gres gpu:1`; one GPU job at a time | proposed: admission leases, at most two heavy jobs (tecmo's `resource_admission.py`) | the pod is the guard | runner limits |
| Memory guard | cgroups: a job gets `--mem`, over it is `OUT_OF_MEMORY` | proposed: a declared peak, admitted only with headroom; a SIGSTOP throttle below 3 GiB free (tecmo) | the pod's RAM | runner RAM |
| System packages | rootless Podman, image built once per Containerfile digest | Homebrew, by hand, documented | the pod image | the runner image |
| Python and deps | uv venvs in `shared/`, kept warm | the repo's uv workspace | in the image, or a network volume | `uv sync`, `yarn` |
| Warm caches | `shared/{hf,uv-cache,uv-python,crop-cache}` | `~/.cache/huggingface`, `~/.cache/uv`, `.local/cache` | network volume (proposed) | actions cache, at most |

## Local Mac (`local`)

**Character:** the owner's personal laptop and the main place work happens. 24 GiB of memory,
14 cores, MPS, a 460 GiB internal disk that is nearly full (19 GiB free on 2026-11-08). "Memory
is a major constraint and so is hard drive space. This machine is suffering and needs relief."
"Local running at 99% is scheduled or a mistake."

**Budget (proposed, from `vibes.json` and tecmo's admission rules):**
- A job is **heavy** at 2 GiB or more peak, whatever it runs on (MPS, MLX, CPU pools).
- At most **two heavy jobs** at once, across both repos (the ledger is shared).
- Keep **6 GiB of memory free** (`reserveGiB`); admit a job only if its declared peak fits.
- Keep **15 GiB of disk free** (`diskFreeGiB`); a job that would cross it does not start, and big
  outputs never stage here (they go to the archive or stay on the worker).
- CPU: no more than about 75% of cores for longer than a few minutes, unless it is a scheduled
  run the owner knows about.
- The local GPU (MPS/MLX) is one shared device: one job at a time, booked in tecmo's log.

**Prefer the 5090 instead** for anything over about 15 minutes, over 4 GiB peak, or any GPU job
(owner decision 1 in the README). Local stays for: interactive work, small and fast jobs, tests,
and the single writer of a hot store (the block store, tecmo's Qwen3 SQLite) until that store
has a snapshot policy.

**Queue and guard (proposed):** no Slurm on the Mac. A small admission lease does the job:
`acquire(peak_gib, slots=1)` writes a lease file, checks free memory and disk against the
budget, waits or refuses; the lease is released on exit. tecmo already has this
(`tools/corpus-build-snapshot/resource_admission.py`: lease dir, max 2 heavy, profiles, a SIGSTOP
throttle) and `deno task machine:headroom -- --peak-gib N`. football-scans has the budget in
`vibes.json` and no tool. A FIFO of job files is optional; most local jobs are started by an
agent and only need the lease.

## The 5090 over Tailscale (`worker:5090`)

**Character:** "a comfy home. this is a portable place that we can set up properly, jobs should
have the context they need." "5090 running at 99% is good." RTX 5090 32 GB in WSL2 Ubuntu 26.04
on the Windows box `5090-dreams`; the Slurm node offers 24 CPUs, 52 GB and `gpu:1`; about 545 GB
free of 1 TB; no sudo, rootless Podman with the NVIDIA CDI device. Shared with tecmo and, per the
host's own `~/AGENTS.md`, "shared by several people".

**Budget:** whatever Slurm grants. Ask for what the job uses (`jobstats <id>` shows real peaks);
a job may use all 24 CPUs and 52 GB when it holds the node. Disk: keep 100 GB free on the host
(proposed), since caches grow there now (the crop cache is 217 GB).

**What makes it comfy (proposed):**
- **Assets present by version** under one host root, checked against manifests
  ([assets.md](assets.md)), so a job never uploads a corpus or a store from the Mac.
- **Envs built once**: a Containerfile per job family, tagged by its digest (as now), and uv
  venvs in `shared/` from the package's own lock or requirements, not a hand-pinned list in the
  setup script.
- **Weights from HF** at a pinned revision into `shared/hf`, not uploaded from the Mac.
- **The queue lives on the host.** Idle-time work (Marker parity) resubmits itself from a Slurm
  job, so it does not stop when the laptop sleeps (owner decision 5).
- **Context:** the host's `~/AGENTS.md` already tells agents the rules. The job root
  (`~/gpu-jobs/<repo>/`) gets a README saying what lives where, and each asset root a manifest.

**Failure modes** (tecmo's primer): a Windows driver update breaks CUDA (`wsl.exe --shutdown`);
a TDR leaves processes spinning; a Windows reboot leaves a stale Slurm job. Long jobs carry a
stall watchdog and are resumable by receipt.

**Booking:** Slurm orders host jobs, so no ledger line is needed for them; but a job submitted by
hand over ssh outside Slurm is invisible to the queue, and is never allowed.

## RunPod-like (`cloud`): supported, out of scope for now

**Character:** "try to maximize it by the minute. bootstrapping the pod is valuable time wasted."
Per-minute billing, needs the owner's go every time, `budgetPerWeek` 10, `disabled` in
football-scans' `vibes.json` while the 5090 is available. Kept because "the 5090 won't last
forever".

**What makes a pod worth its minutes (for phase 3):**
- A **prebuilt image** per job family (the retired GHCR image shows the way), so setup is seconds.
- A **network volume** in the pod's data center holding the asset replicas, venvs and HF cache,
  so a pod mounts its context instead of downloading it. Its cost is per GB-month, so it holds
  only what the next runs need.
- Assets that have a public origin are fetched from it with sha256 checks (the Paddle pod jobs
  already fetched PDFs from archive.org).
- The job's smoke step runs on the 5090 or local first; a pod only ever runs a proven job.
- The existing guards stay: one pod per repo, a deadline of min(`max_hours`, budget/price),
  `pod_watchdog.py` (deadline, stall, grace), always terminate.

**Acknowledged others:** vast.ai is the same shape (a rented container by the minute). AWS
(EC2, Batch) and GitHub Actions larger runners could host CPU-heavy builds. Cloudflare, Vercel
and Firebase are `app`, not job targets. None is in scope; a new target is a new adapter on the
same job spec, not a new job format.

## CI (`ci`)

**Character:** "a good showcase of our portable principles. In there we have externals managed
by yarn and uv, does not connect to other stores, github only." Hooks and GitHub Actions; fast
tests, seconds.

**Rule:** a CI run reads only what `yarn` and `uv` fetch and what is committed. It never reads
the archive, the store, the 5090 or HF. That is why it is the showcase: a job whose smoke step
runs on a committed fixture (a one-page corpus, a ten-row store) proves the job is portable. Jobs
that read real assets declare `ci: "no-op: <reason>"`, as the model packages do now.

## The archive (not a target)

**Character:** "a slow usb hard drive I'm using to keep this machine alive. It's very slow."
`/Volumes/Archive`, APFS on a spinning USB disk, about 3.6 TB, mounted on the Mac only.

**Rules (existing, from the toolchain skill's storage reference and tecmo's primer):**
- The archive is **the record**: every asset version that matters has its home here.
- It is **never a job's working directory**: no SQLite WAL on it (tecmo's Qwen3 jobs stalled),
  no random reads in a loop. Jobs read a replica or a staged copy.
- Code fails when the drive is absent; it never falls back to writing on the internal disk.
- A copy is verified (counts and sizes or hashes) before its source is deleted.

**New (proposed):** writes to it are sequential and by version (a pulled output folder, a
snapshot), with a manifest. It is reached by other targets only through the Mac (rsync over
Tailscale from the Mac), so syncs are scheduled like any job.
