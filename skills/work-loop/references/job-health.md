# Job health, performance review, and the trust ladder

Every long-running or GPU job earns the right to run unattended for hours by passing four stages:
a code-and-policy review, a small-sample smoke test, a time-boxed burn-in on the real full
dataset, and monitored graduation along the trust ladder. See [resources.md](resources.md) for the
resource plan, per-machine rules, and reuse/receipt policy.

## Stage 0 — Code review for organization & performance policy

Before launching any run, review the job code against these rules. For its speed (batching, what
feeds the GPU, repeated work) use the `job-dust-off` skill: a green smoke does not show it.

- **Autoscale to available hardware:**
  - Size CPU/RAM worker pools with `host_core.pool_size` rather than hardcoding counts or using
    `os.cpu_count()`.
  - Size GPU workers with `host_core.gpu_parallelism` against **free** VRAM minus a **4 GiB WSL2
    spillover reserve**, and cap each worker with `cap_cuda_memory(gpu_memory_fraction(...))`.
- **Data access & caching:**
  - Read only needed columns and files (column projection, targeted row groups, no full-table loads).
  - Release and stream per source; verify flat memory across sources with `rig_core.bounded.assert_flat`.
  - Keep hot reads in a `.local` stale-while-revalidate (SWR) cache with a long no-check TTL and
    an even longer SWR TTL instead of hammering cold `.archive` storage.
- **Reuse & `--dry-run`:**
  - Verify `--dry-run` before any multi-hour run: confirm stage reuse/skip decisions, receipt
    digests, and estimated compute/disk match expectations.
  - **A step's key names everything the step reads.** A released, immutable input (a release
    with a sha manifest checked on open, a model asset) may be keyed by its version name;
    anything that changes in place (`.local/` data, host state, hand-rebuilt caches) is keyed by
    content. A hand-typed version for mutable data is a label, not a key. Ask of each step:
    which of its reads are mutable, and does the key digest them? (`example-legacy`, 2026-12-10: identity
    keyed on `--directory-version` while reading a rebuilt directory and unified-player-data.)
  - A run made before receipts gets them by a backfill that digests the same outputs a run would,
    then a dry-run against it says what reuses; a step whose output digest is missing reruns.

## Telemetry: every stage runs under the sampler

Run the job's command under `host-core sample --out RUN -- CMD...` (host-core 0.6+): it writes
`RUN/telemetry.jsonl` every 30 s (GPU, RAM, swap, CPU, disk, the job's RSS) and passes the exit
code through. The job reports its units with `host_core.Progress(total=N).advance(n)` (a no-op
outside the sampler), which gives the analyzer a unit rate; without it a stall looks busy.
`host-core job-doctor RUN/telemetry.jsonl` reads the file at any point. A hand-rolled
`nvidia-smi` loop is not telemetry: `job-doctor` cannot read it.

## Stage 1 — Small-sample end-to-end smoke (~2–5 min)

Run the full pipeline end-to-end on a **~5–10% legitimate sample** (real inputs, not synthetic
mocks) for **~2–5 minutes**:

- Proves the full pipeline executes cleanly from input read to final output write.
- Proves receipts are written and resume/stage-reuse works when re-invoked.
- Proves `host-core job-doctor` passes green with no resource or hygiene warnings.

## Stage 2 — Full-dataset time-boxed burn-in (~5–10 min wall-clock cap)

Run against the **real full dataset** with a **~5–10 minute wall-clock cap** before committing
hours:

- Proves cold-start warm-up, worker scaling, and data-loader throughput on the actual dataset shape.
- Proves VRAM headroom stays above the 4 GiB WSL2 spillover reserve and host memory stays flat
  (`rig_core.bounded.assert_flat`) under real batch sizes and file counts.
- Establishes the baseline envelope (`vram_gib`, `gpu_util_floor`, `ram_gib`, `swap_ceiling`,
  `unit_rate_floor`) used to monitor Stage 3: `host-core job-doctor RUN/telemetry.jsonl
  --envelope-out envelope.json`, kept beside the job spec.

## Stage 3 — Full delivery run & trust ladder

Monitor the full delivery run against its Stage 2 baseline envelope (`vram_gib`, `gpu_util_floor`,
`ram_gib`, `swap_ceiling`, `unit_rate_floor`): `host-core job-doctor RUN/telemetry.jsonl
--baseline envelope.json`. Use **sustained (≥3 min) triggers** before alerting
or aborting so transient batch boundaries, GC pauses, and checkpoint writes cause zero false alarms.

| Trust level | When it applies | Check cadence & promotion |
| --- | --- | --- |
| `untrusted` | New or recently changed job | Early check (2–5 min), then every ~20 min; promotes to `provisional` after passing Stage 1 + Stage 2 and holding inside its envelope |
| `provisional` | Passed smoke + burn-in, first full runs | Check every ~1–2 hours; promotes to `trusted` after clean full deliveries with consistent receipts and flat memory |
| `trusted` | Proven across multiple clean deliveries | Standard start, mid-run, and expected-finish checks. The key follows what shapes resources (host request, model, workers, batch, sources, steps, `code_version`), not file edits. A **red** finding (spill, swap thrash, rate collapse, crash under load) blocks the next full run until a burn-in clears it; a **yellow** one (drift from the step's baseline) is a warning on the run record and never blocks |

## The 6 aberrant-job signatures & recovery

`host-core job-doctor <telemetry.jsonl>` reports each signature by its code once it holds for the
streak (sustained, never a single sample). The rate and starvation checks need the job's progress
in the telemetry (`unit_rate`); without it a stalled job looks busy.

| Code | Signature | Symptoms | Root cause | Recovery |
| --- | --- | --- | --- | --- |
| `vram_spillover` | **VRAM spillover / thrash on WSL2** | Free VRAM drops below the 4 GiB reserve; GPU util collapses while host RAM spikes and step time jumps 5–20x | Uncapped allocator or too many GPU workers spilling into shared host RAM | Cancel job; lower `host_core.gpu_parallelism`, enforce `cap_cuda_memory(gpu_memory_fraction(...))`, reduce batch size, and re-verify in Stage 2 |
| `swap_thrash` | **Swap thrash** | Host RAM exceeds `ram_gib`, swap climbs past `swap_ceiling`, and sys CPU% spikes | Too many CPU workers, retained per-source buffers, or unbounded in-memory cache | Cancel job; size workers with `host_core.pool_size`, enforce `rig_core.bounded.assert_flat` per source, and cap LRU cache bytes |
| `gpu_starved` | **Starved / underutilized GPU** | GPU util stays below `gpu_util_floor` for ≥3 min while CPU or I/O waits | Data-loader bottleneck, tiny batches, or synchronous per-item reads | Cancel job; stage hot reads in `.local` SWR cache, project only needed columns, and tune prefetch/workers within RAM budget |
| `disk_hammering` | **Disk hammering / cold re-reads** | High read IOPS/latency on `.archive` and `unit_rate` below `unit_rate_floor` | Repeatedly scanning cold `.archive` files or reading whole files instead of caching hot inputs | Cancel job; move hot reads to `.local` SWR cache (long no-check + longer SWR TTL) and read only needed columns/files |
| `memory_creep` | **Memory creep / leak** | RSS climbs steadily across sources or epochs instead of staying flat | Objects, tensors, or file handles retained across loop iterations | Cancel job; isolate per-source state, release/stream per source, and gate with `rig_core.bounded.assert_flat` in Stage 1/2 |
| `rate_regression` | **Stall / zombie / throughput regression** | `unit_rate` drops near 0 (or under a third of `unit_rate_floor`) for ≥3 min, no log/receipt progress, or orphaned children after exit | Deadlocked worker pool, hung IPC/network call, or un-reaped child processes | Kill process group and reap orphans; fix timeouts/shutdown, then verify resume from last receipt in Stage 1 |
