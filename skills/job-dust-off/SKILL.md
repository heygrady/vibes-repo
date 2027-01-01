---
name: job-dust-off
description: Review and tune a job before it runs, then confirm the tuning worked - read the code for likely bottlenecks (work done one item at a time, small batches, a single thread feeding the GPU, the same preparation repeated per fold, exact repeats, slow precision), measure the rate, how busy the GPU is and where the time goes on the smoke, fix what is cheap, prove the outputs still match, and watch the full run's first minutes against the expected rate. Use before running any GPU or long CPU job you have not run in this session, when dusting off an old trainer, labeller or scorer, when a job is slower than expected or the GPU use is choppy, or when asked "is this efficient?".
---

# Job dust-off

A green smoke says a job works. It doesn't say the job is fast. This skill is the review in between:
where the time goes, what is cheap to fix, and whether the fix worked.

**Expect to find something.** Most of our jobs were written to be right, once, and then reused with
the settings they had. The usual story is a GPU that stops and starts because one CPU thread reads,
prepares and sends small batches to it. Plan the dust-off as part of running the job, not as an
extra.

**When:** any job you have not run in this session, every time a job comes back after a break, and
whenever its data, model or machine changed. A job you tuned an hour ago only needs the watch in
step 6.

**Is it still wanted?** Ask first. A job whose model, data or build path was replaced is retired, not tuned:
delete the spec and the scripts only it used (git keeps them), and list the data only it read so that can go
too. A job that is still wanted is brought on policy before it is tuned: its logic lives in its model or
label package ([model-package](../model-package/SKILL.md), [label-rig](../label-rig/SKILL.md)), it reads the
current versions, and it declares its tier so it runs on any host.

**How much time to spend.** Weigh the minutes of review against the hours saved over the runs you
expect. Doubling the speed is common, and some jobs have gone five or ten times faster, so a job of
hours is worth a careful look. A five-minute job that already has a profile is usually fine as it is,
unless it runs many times.

**Neighbours** (all in `work-loop`'s `references/`): `resources.md` has the resource plan (memory, disk,
which machine) and `job-health.md` the smoke, burn-in and trust ladder, telemetry and failure
signatures. This skill is about speed, and its measurements come from those same runs.

## The three things that matter

Training, labelling, scoring, embedding, processing and serving jobs look different and slow down
for the same reasons:

1. **Preparing.** Get the next piece of work ready in parallel, ahead of the GPU or CPU that will use
   it, and just in time. A few batches ahead keeps the loop fed; preparing everything first costs
   start-up time, memory and disk.
2. **Batching.** Hand each stage enough to chew on that it rarely stops. Fill batches by size (tokens,
   pixels) rather than by count, and collect answers in groups.
3. **Parallel.** Our tools are built for it: thread and process pools, parallel tokenizers, DuckDB,
   data loaders, server slots. Use it wherever the work is independent, sized to the measured memory
   and the cores you have. A few workers usually give most of the gain.

[references/cases.md](references/cases.md) has real jobs for each, with what they gained and what
did not help.

## The path

### 1. Read the code

Follow one item from disk to the saved answer and ask of each stage: does it run once per item, once
per batch, once per fold, or once? Which processor does it use, and what waits while it runs?
[references/bottlenecks.md](references/bottlenecks.md) lists what we usually find and the usual fix.
Write down your guess at the slowest stage before measuring; the difference teaches you something.

**Start with what happens before the first step.** Read the job's inputs and outputs and check:
- Does the first step read each input, and all of it? What the first step does not read arrives
  `later`; what no step reads is left out with `only` (or its fingerprint is read from a manifest,
  never by downloading unused directories).
- Are any `drive.reads` or `drive.writes` pointing at **>500 loose files** (or missing
  `"drive": {"pack": true}`)? Pack them first (`>5,000` loose files is a hard blocker on Drive,
  GCS, S3, and Dropbox).
- Are overlapping bundles fetched repeatedly across runs, or are intermediate shards / uncompressed
  copies left inside `$OUT` beside compressed outputs? Collapse to one packed bundle, gate host
  caches on `.whole` + md5, and delete intermediates before upload
  (vibes-repo `packages/scheduler/docs/drive-jobs.md`, Start fast).
**Then the smoke:** it takes a small sample. A smoke that runs the whole job with a shorter clock
proves nothing and gets cut off.

### 2. Measure the smoke

**Start from the profile.** A job that uses `host_core.Progress` times itself: `progress.feed(...)`
around its batches, `progress.stage("gpu")` around the work, and the settings that shape its speed.
The job doctor then prints one `profile:` line, and warns (`starved_feed`) when the loop waited 25% or
more of its time. `vibes-scheduler trust JOB.json` keeps it with each run, so compare with the last
one. If the job has no profile, adding those lines is the first fix.

Four numbers:

| Number           | Where it comes from                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Rate             | Items a second, in the unit that costs time (blocks or tokens rather than pages)            |
| GPU busy         | The job's own timers: how long the GPU loop waited for its next batch. Where the sampler reads the card, `gpu_util_pct` in `telemetry.jsonl` too: the mean, and whether it is steady or choppy |
| Where time went  | Seconds loading, preparing on the CPU, on the GPU and writing; add timers if there are none |
| Hours to finish  | The full run at that rate                                                                   |

Under WSL (the 5090) the sampler leaves the GPU fields empty on purpose, since polling the card is a
suspect in its crashes, so there the timers are the measurement. Don't poll `nvidia-smi` yourself. Leave loading and warm-up out of the rate, or a short smoke looks slower than the job is.

**A busy GPU can still be slow.** The percentage says something was running, not that it was
running well. At 85% or more, look at precision, batch size and repeated work; well below that,
look at what feeds the card.

### 3. Fix what is cheap

**Look for a shared rig first.** For a model scoring many rows of text, `example-models`' `score-core`
is the loop with these fixes already in it (repeats, token batches, preparation ahead, the profile).
CPU pools are sized by `host_core.pool_size` and GPU workers by `host_core.gpu_pool`. When you write
the same fix a second time, move it into a shared package.

Change one thing at a time when you can, so you know what helped. A speed test on real inputs takes
a minute or two: a few thousand items, each setting in turn, preparation timed apart from the GPU.
Repeat the first setting at the end: the same test can run at two speeds minutes apart.
Test the guess: a bigger batch often helps short text and often does nothing for images.

Stop when the next fix would cost more time than it saves over the runs you expect.

### 4. Check that the outputs match

Run old and new on the same items and compare: the largest and average difference, and how many
answers changed. Reordering or regrouping batches moves the last digits, and so does bf16; a
changed answer deserves a look before you go on. Record a setting that changes the numbers
(precision, for example) with the output.

### 5. Write it down

One row per job, where the work is planned (the ticket or project table):

| Job | Rate before, after | GPU busy before, after | Where the time went | What changed | Outputs match |
| --- | ------------------ | ---------------------- | ------------------- | ------------ | ------------- |

Say which numbers are measured and which are expected. "Not measured yet" is a fine entry until the
smoke has run.

### 6. Watch the full run

Look within a few minutes, and again at about ten: is it at the rate the smoke promised, and is the
GPU steady? A smoke is too short to show a feed that falls behind, and dense inputs often come
later in the list. Fill in the "after" numbers from this run. If the tuning did not carry over, find
out why before the next job copies it.

## A job that is already running

It is fine to improve your own job mid-run. Work out whether it pays: time saved on what is left,
less the restart and anything redone.

1. **Check that it can resume** before you stop it: finished parts are on disk, the script skips
   them, and the spec says so (`self_resumes` in vibes-scheduler). Make a copy of the finished parts.
2. **Test beside it.** If memory allows, freeze your own process (`kill -STOP`), run the speed test,
   and let it go on (`kill -CONT`, in a shell `trap` so it happens whatever the test does). Nothing
   is lost and the measurement is clean.
3. **Restart after a finished part,** and check that it skipped what was done.

If the outputs of the two halves differ at all, record which half used what. Someone else's job is
theirs to pause: tell them what you found.
