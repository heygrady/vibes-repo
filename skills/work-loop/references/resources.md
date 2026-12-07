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

For a costly pipeline run, name the delivery and map the affected stages: inputs, model or code,
outputs, and dependencies. Separate evaluation on a small representative sample from a delivery
run. Prove fixes small and bank compatible fixes; when an in-flight fix is expected within about a
day, include it in the batch unless a delivery need justifies going sooner.

Use existing receipts and layer-store's audit and carry to find valid products. Check their input
identity, integrity, contract and coverage; unknown provenance needs investigation. Print each
stage's reuse or rerun decision and why, including estimates, before launch. A downstream change
need not rerun unchanged upstream stages. If the path cannot reuse a valid product, make that
capability available before the expensive delivery. Give stages durable interfaces and receipts in
their owning packages so the next agent can use them without reconstructing a one-off command.
For training versus inference, see model-package's stacks and versions guidance.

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
