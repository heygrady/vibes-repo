# Resources: plan memory, disk and compute before a job runs

Managing resources is a policy, not luck. Owner, 2026-11-09:

> managing resources is the missing policy:
> - be intentional about memory
> - be respectful of disk usage
> - plan your cpu parallelization or gpu job
>
> You can use memory. On the 5090 or a runpod, maximizing is fine enough. On the mac,
> overrunning is bad. But, if you plan it you can schedule it. You should not schedule on this
> mac or any computer without understanding your memory profile. And if you have no clue then
> you're probably missing a self-review step.

It was written after a football-scans fold job that had never been measured reached 31 GB on a
24 GiB Mac and nearly hung it.

## The resource plan

Before a job runs anywhere at real scale (a training run, a feature build, a corpus pass, a
batch of reviewer calls), write its plan in the ticket. It takes four lines:

- **Memory:** the peak, what drives it (model, batch, cache cap, workers × per-worker), and how
  you know: measured on a tiny input and one real part, scaled from that. "It streams" is not a
  number.
- **Disk:** what it writes, where and how big; the free space before and after; what gets
  deleted when it ends. Don't copy inputs that already exist as products.
- **CPU/GPU:** workers and threads (and why that many, given what else runs), the GPU job spec
  and its booking, and the expected wall time.
- **Where:** which machine, and why that machine.

**No idea of the peak** means a self-review step is missing. Stop and measure: run on a tiny
input under `/usr/bin/time -l` (macOS max resident size) or `tracemalloc`, read the code for
anything that grows with the data, and only then schedule.

## Plan the work before the resources

For a costly pipeline run, separate four decisions: **retrain weights**, **rerun inference**,
**evaluate** (small representative sample or saved rows), and **deliver** (full corpus run).
Name the delivery and map the stage graph: inputs, model or producer version, outputs, and
dependencies, identifying the first changed dependency and what it truly invalidates. Prove fixes
small and bank compatible fixes; when an in-flight fix is expected within about a day, wait and
include it in the batch unless a delivery need justifies going sooner.

Use existing receipts and layer-store's audit and carry to find valid products:

- **Key on declared versions and data digests, never source-code hashes** (`vibes-store`
  `references/datasets.md`). Check input versions and digests, model and declared producer versions,
  config, schema, integrity, and coverage. Code identity (commit, dirty flag) is provenance only.
- **Missing provenance is unverified**, never a cache hit; investigate or rebuild the affected
  stage. Comparing products across different file formats (e.g. JSONL vs Parquet) requires a
  row-level semantic comparison, not a byte comparison.
- **Declare dependency edges from real inputs, never execution order.** Wiring a step `after` its
  predecessor in a script couples independent branches (e.g. a stats-only model retraining on every
  text refresh). Parameterize edges by mode or control when a flag changes what a step reads.
- **Verify reused outputs and isolate shared work folders.** A matching input receipt is not
  enough: verify that prior outputs still exist and match their recorded digests before reusing
  (and hash weight directories, not only path strings). Never let a reused work folder carry
  symlinks or side-files planted for a different step; each consuming step links its own fresh
  inputs and excludes downstream-owned files from upstream output digests.
- **Print the plan before launch:** each stage's reuse or rerun decision, the reason, estimates
  (time, compute, storage), and the product delivered. If every stage reuses, do not launch. If the
  launcher cannot reuse a valid unchanged stage, build that capability before the expensive run.
- **Keep durable interfaces and receipts in owning packages** so the next agent can reuse them
  without reconstructing a one-off command. For training versus inference, seed variance, and
  ensembles, see model-package's stacks and versions guidance.

## Per machine

| Machine | Memory | Disk | Booking |
| --- | --- | --- | --- |
| The Mac (shared with other sessions and the owner's apps) | Overrunning is bad: keep the job's planned peak well inside what's free, never start while swap is high (the repo's AGENTS.md gives the number) | The disk floor (disk-upkeep) and any floor the repo adds | Heavy local work (about 2 GiB or more at peak) is booked in the shared log with its planned peak |
| A leased GPU worker (the 5090) | Using most of it is fine: size batches, workers and caches to fill it | Its own floor; clean up after the run | GPU booking per the repo's protocol (Slurm, the shared log) |
| Cloud (RunPod, when enabled) | Same as the worker: maximize | The volume you pay for | Billable: the owner's approval and budget first |

Being able to plan a job is what lets you schedule it. A job with a known peak that fits can run
on the Mac. A job without a plan runs nowhere.

## Memory: be intentional

- **Load what you need:** read products a batch at a time. Never hold the whole dataset.
- **Cache what is hot under a cap:** an in-memory LRU capped by bytes (rig-core `bounded.LRU`,
  quick-lru in TypeScript), counted in the plan's peak.
- **Workers multiply memory:** N processes each holding a model is N times the model. Plan the
  worker count from memory, not from `os.cpu_count()`.
- **Data-heavy model code** follows model-package `references/data-access.md` (just in time,
  bounded, no copies), with a fast-tier peak test.

## Disk: be respectful

- **Look up what you are about to make** in the machine contract
  ([disk-upkeep `references/contract.md`](../../disk-upkeep/references/contract.md)): one row per kind of
  data says where it goes and what may stay here. Hosts run jobs, Drive stores assets, the Mac edits and
  orchestrates.
- **No shadow copies of inputs:** read products where they are. A disk cache is a declared asset
  (record, measured size, lease) with a reason.
- **Measure before a big write, and check the floor.** Scratch gets an expiry and is deleted at
  the end of the job (`disk-upkeep`, `local-upkeep`).

## CPU and GPU: plan the job

- **Choose parallelism deliberately:** workers × threads (BLAS, torch, tokenizers) within the
  machine's cores, minus what other sessions use. One fold or one part per GPU job unless the
  plan says otherwise.
- **Give a GPU job a spec:** inputs present as leased replicas, memory and time requested, output
  written as it goes, a receipt. Book it.

## Self-review

Before scheduling, read your own job the way a reviewer would. What grows with the data? What is
held across the loop? What runs N times in parallel? Where does the output go? If you can't answer
these, you aren't ready to schedule it.

## Monitor running jobs

For the full 4-stage qualification gate (code review, smoke, time-boxed burn-in, trust ladder) and
the 6 aberrant-job signatures with recovery steps, see [job-health.md](job-health.md).

Owner, 2026-12-09: never fire and forget a local or remote job, and never let a slow or
misconfigured job keep burning time because of sunk cost.

- **Check cadence (using timers, never poll loops):**
  1. **Early check (2–5 minutes):** catch startup failures, bad paths, missing data, or wrong
     resource utilization immediately.
  2. **Mid-run check:** at the predicted halfway point (or every ~20 minutes until the process is
     proven and trusted; every 1–2 hours thereafter for long runs).
  3. **Expected finish:** verify completion, receipts, and resource stats (`sacct` / RSS / wall).
- **Stop and fix when off spec:** if a job is running longer than expected, under-utilizing CPU/GPU,
  spiking memory/sys time, or fighting data access patterns, **cancel it, fix the bottleneck, and
  relaunch** (preserving any reusable outputs). Letting a bad process grind to completion is a
  mistake; fixing performance and relaunching is always the right call.
