---
title: "Job-health burndown: no needless runs, no wasteful runs, across four repos"
status: open
track: workflow
created: 2026-12-10
updated: 2026-12-10
---

Owner (2026-12-10): "Get this organized and let's plan out how we will burn this down
systematically. We don't want to lurch ahead and we don't want to stop short. [...] recent work
lost more than 48 hours of wasted time due to model jobs that ran when they didn't need to or used
resources inefficiently."

Owner (2026-12-10, second pass): "Let's start on Wave 0. [...] make sure we're not stopping
short." Asked for the plan to be read for mixed, hidden and shadow domains, and for anything that
unlocks the later waves to move first.

This is the umbrella. It holds the order, the domain map and the exit test; each wave's work lives
in the ticket named for it, in the repo that owns the code (`cross-repo` skill). Consumers carry a
pointer here.

## Where the 48 hours went (tecmo logs, 2026-12-05 to 12-09)

1. **Ran when it didn't need to.** A rebuild recomputed about 14 h of unchanged finder and linker
   work. `--reuse-from`, `--dry-run` and the generic engine (`stage-receipts/step_reuse.py`) landed
   after, but no producer declares a step version yet, `--rerun-from` is still the escape hatch,
   and `FRESH` in `ratings_path_steps.py` still deletes train and hybrid output.
2. **Ran inefficiently.** VRAM spillover on WSL2 (GPU workers sized on total, not free, VRAM),
   a fill thrashing inside its 16G cgroup for 10 min before a human cancelled it, and GPU steps
   below 70% utilization (`261207-batched-inference-by-default`).
3. **Noticed late.** Nothing samples a job or reads its health automatically: tecmo's job
   scripts each write their own `gpu-samples.txt` (`memory.used` every 2 s, no time stamp, no
   RAM, swap or progress); `host-core job-doctor` exists but nothing calls it.

## What exists (verified 2026-12-10)

- Policy: `skills/work-loop/references/job-health.md` (stages 0-3, trust ladder, six signatures),
  in `@heygrady/vibes-repo-skills@0.17.0`.
- `host-core@0.5.0` (vibes-model, same commit as `rig-core@0.20.1`, `b132e3a6`):
  `gpu_parallelism`, `gpu_memory_fraction`, `cap_cuda_memory`, `pool_size`, `job_doctor` and its
  CLI. `job_doctor` reads `telemetry.jsonl` rows shaped like its `Sample` dataclass (ts, vram,
  GPU util, RAM, swap, CPU, disk MB/s, `unit_rate`) or legacy `samples.txt`.
  `bounded.assert_flat` is in rig-core, not host-core.
- `vibes-scheduler@0.7.1`: run, pull, stop, clean, status, booking, health. No telemetry, no
  job-doctor, no trust record, no run modes.
- Pins: football-scans skills `^0.16.21`, tecmo `^0.16.17`. Every vibes-model git pin in both
  repos (rig-core, match-core, and tecmo's eight direct host-core pins) rides the one tag
  `rig-core@0.20.0` (`8b0bad1e`, host-core 0.4.1). football-scans gets host-core only through
  rig-core. Both repos are on Python 3.13 (football-scans' AGENTS.md still says 3.12).

## Domain map (mixed, hidden, shadow)

Read 2026-12-10 against the `code-organization` vocabulary. Shadow domains are the missing
contracts that pushed us toward the hacks; they are why wave 1 exists.

**Shadow (missing contract, now named):**

- **S1 Job telemetry.** No declared record of what a running job looks like. Each job script
  invents a sampler; `job_doctor` guesses between two formats. Home: host-core owns both sides
  (the `telemetry.jsonl` schema, its writer and its reader), so the analyzer and the sampler
  cannot drift. Wave 1.
- **S2 Job progress.** `rate_regression` and `gpu_starved` need a unit rate and nothing reports
  one; a stalled job looks like a busy one. Home: host-core, a tiny API a job calls
  (`progress.advance(n)` writing `progress.jsonl` atomically) that the sampler folds into
  `unit_rate`. Wave 1; jobs adopt it as waves 2 and 3 touch them.
- **S3 Step version (staleness).** What makes a step's output stale was never declared, so we
  got code-hash keys, `--rerun-from` and `FRESH` deletion lists. The engine already compares a
  declared `version`; the contract is: a step's version changes in the same commit that changes
  what it writes, and `--dry-run` is the review. Wave 2.
- **S4 Job identity.** The trust ladder needs "the same job" across runs; nothing defines it.
  Contract: a job is its spec file path; its trust resets when the spec digest or its declared
  code version changes. Wave 4.
- **S5 Run modes.** Stage 1 needs a real 5-10% sample and Stage 2 a wall-clock cap; no job
  declares how to run small. Contract: the job spec declares `modes.smoke` (the `--set` values
  that pick the sample) and the scheduler supplies `modes.burnin` (the time cap) generically.
  Wave 4.

**Hidden (engulfed copies of a domain that has a home):**

- **H1 GPU admission** lives in tecmo `stage-receipts/source_pool.py` (`vram_share`),
  football-scans `tools/rented-gpu/jobs/gpu_vram.py`, and `nvidia-smi` arithmetic in bash job
  scripts. Home: host-core `gpu_parallelism`. Wave 3.
- **H2 Generic step reuse** lives in tecmo `stage-receipts/step_reuse.py`; football-scans has its
  own cascade reuse. Home undecided by design: vibes-model `261207-cascade-planning-shared-tooling`
  compares first. Wave 5.
- **H3 Monorepo pins by one tag.** Both repos pin rig-core, match-core and host-core at the
  `rig-core@X` tag. Settled in wave 0: it is a written rule (`cross-repo`
  `linking-and-pinning.md`, workspace siblings pin together or uv refuses two URLs) and
  `repo-doctor` keeps it, but `pin --latest` refuses a set rather than moving it, and `pin <name>`
  missed a member: [261210-standards-repo-doctor-pin-sets](261210-standards-repo-doctor-pin-sets.md).
- **H4 A published package pinning a third repo.** Found in wave 0: football-scans' `block-store`
  and `embeddings` named their own vibes-model tag, and uv honours a git dependency's sources, so
  tecmo could not move its vibes-model pins until football-scans released. Fixed at the source
  (both name no tag, football-scans pins vibes-model once at its root) and written into the
  `cross-repo` skill ("A published package names no tag for a third repo's package").

- **H5 tecmo `resource_admission.py`** (3,743 lines in `tools/corpus-build-snapshot`): a
  fail-closed admission and process-guard system for production corpus stages on the Mac, beside
  host-core's `admit`, `pool_size` and process proofs. Found 2026-12-10 while looking for the stage
  path's sampler. Not job health's to move now (it works, and moving it is a repo job); named so
  wave 5 and tecmo `261130-receipts-and-reuse-domain` / `261130-model-packages-compliance` weigh it
  against host-core instead of growing it.
- **H6 Corpus deliveries launched by hand.** The stage path and ratings path run on the 5090 from
  hand-made sbatch scripts in `~/gpu-jobs/...` (Slurm 1998, 2002), not from a checked-in
  vibes-scheduler job spec, while 15 of tecmo's smaller jobs have specs. The scheduler cannot
  watch, gate or trust a run it does not launch, so the exit test needs these two specs (wave 2
  for the stage path).

**Mixed (two things coupled that should be two plus a declared integration):**

- **M1 Job scripts** mix the job's work with sampling, admission and DONE markers. After waves 1
  and 4 the script does the work; host-core samples and admits; the scheduler wraps and judges.
- **M2 tecmo `stage-receipts`** mixes tecmo's product receipts with a generic source pool and the
  GPU share. H1 and H2 pull the generic parts out; receipts stay.

## The waves

Each wave ends green and released before the next one leans on it. A wave may overlap the next
only where it touches different code. Interim rule until wave 4 ships: no corpus run without its
`--dry-run` reuse plan pasted in the ticket and a Stage 1 smoke logged (AGENTS.md "Prove small,
bank fixes, run once" already asks for this; the waves make it mechanical).

### Wave 0 — Policy and pins current (today)

1. vibes-repo (this branch): fix `job-health.md` — `rig_core.bounded.assert_flat`; a code column
   on the signature table naming the analyzer's codes (`vram_spillover`, `swap_thrash`,
   `gpu_starved`, `disk_hammering`, `memory_creep`, `rate_regression`, which is the stall row);
   say the rate and starvation checks need progress telemetry (S2). Land by `vibes-flow
   ceremony` so the consumers upgrade once, to the fixed skills.
2. football-scans: `yarn vibes:upgrade` (skills, `@heygrady/*` tools, vibes-model pins to
   latest), then `yarn repo-doctor check`, `yarn check`, `yarn test`; AGENTS.md says Python 3.13.
3. tecmo: the same. Check `vibes-flow status` for holds first; the ratings-v6 session owns
   ratings code, not pins.
4. H3: after the upgrade every vibes-model pin is either one tag or several tags at one commit.
   If uv refuses two URLs for host-core (its own tag beside the one rig-core implies), pin all
   vibes-model packages at one tag and write the convention into the `cross-repo` skill; if uv
   accepts it, record that each package pins its own tag.
5. Verify in both repos: `uv run host-core job-doctor --help` and `host-core gpu-parallelism
   --help` run; `.agents/skills/work-loop/references/job-health.md` is the fixed text.

Done when: both repos green on the new pins, pushed; this ticket's log says how H3 went.

Status (2026-12-10): items 1, 2, 4 and 5 done; football-scans is on rig-core@0.20.2 (host-core
0.6.0, after wave 1). Item 3 is half done: tecmo has the skills and tools
(`chore/job-health-wave-0`); its vibes-model repin waits on football-scans' next release ceremony
(it publishes block-store and embeddings without their own tags, H4), then one step: bump those two
tags and `repo-doctor pin match-core`. tecmo needs host-core 0.6.0 only when its jobs first run
under the sampler (wave 2's smoke), so nothing waits on it before then. tecmo's AGENTS.md still says
Python 3.12 and rig-core 0.15.0 (left alone: another session had it open).

### Wave 1 — The job contracts (host-core, vibes-model): unlocks waves 2-4

Ticket: vibes-model `261210-host-core-job-telemetry`, a follow-up of `261130-host-core`.
**Released 2026-12-10 as host-core@0.6.0** (rig-core@0.20.2, vibes-model PR #98); open there: the
first live run of the Linux readers on the 5090.

- `host_core.telemetry`: the `telemetry.jsonl` row schema written down in host-core's docs (the
  `Sample` fields plus `pid` and `rss`), a sampler (`host-core sample --out DIR -- CMD...`, stdlib:
  `nvidia-smi`, `/proc`, `vm_stat` on the Mac) that runs the command, writes a row every 30 s,
  and exits with the command's code. job_doctor reads what it writes, by test.
- `host_core.progress`: `Progress(dir).advance(n, total=...)`, atomic `progress.jsonl`; the
  sampler turns it into `unit_rate`.
- `job_doctor` fixes found in the wave 0 read: "sustained" is a sample count (`min_streak=3`),
  which is 6 s on tecmo's 2 s samplers and 90 s at 30 s; the policy says ≥3 min, so the streak
  becomes a duration over row time stamps. The CLI cannot take the Stage 2 baseline envelope
  (`diagnose` accepts one, `cli.py` never passes it): add `--baseline envelope.json`, and
  `--envelope-out` to derive the envelope (`vram_gib`, `gpu_util_floor`, `ram_gib`,
  `swap_ceiling`, `unit_rate_floor`) from a burn-in's telemetry. That envelope file is the Stage
  2 → Stage 3 handoff the scheduler keeps (wave 4).
- Release host-core; bump both consumers (`repo-doctor pin --latest`).
- Done when: a fixture job under `host-core sample` with a forced stall makes `job-doctor` report
  `rate_regression`, and a clean one reports green.

### Wave 2 — Never recompute an unchanged step (the 14-hour hole; tecmo)

Tickets: tecmo `261207-stage-and-ratings-path-reuse-unchanged-steps`,
`261207-steps-resume-finished-work`, with `261130-receipts-and-reuse-domain` for the code-hash
sweep.

1. **Versions that do not move keys (S3).** The engine (`stage-receipts/step_reuse.py`) puts a
   declared `version` into the step key. Declaring versions on every step at once would change
   every key and rerun everything once: the hole this wave closes, opened by its own fix (found
   2026-12-10 reading the engine). So version `"1"` is every step's version before it declared
   one and stays out of the key; the first bump is `"2"`. A test proves the keys of a READS table
   with `"1"` everywhere equal the keys without it.
2. **Stage path declares.** Every step in `stage_path_reuse.READS` gets `"version": "1"`; the rule
   (a commit that changes what a step writes bumps its version, next to its reads) goes in the
   module docstring and the README; `--rerun-from` leaves the stage path. Output digests already
   catch a missing or changed product, so no override is lost.
3. **Proof on the real run.** On the 5090, `--reuse-from` the last stage-path run with `--dry-run`:
   "all reused". Then the same with one step's version bumped: only it and its downstream run.
   Both plans go in the tecmo ticket.
4. **The stage path runs from a checked-in job spec under the sampler (H6, moved up from wave 4).**
   tecmo's 15 job scripts sample with `nvidia-smi` loops (`gpu-samples.txt`, one or two fields)
   that `job-doctor` cannot read, so nothing can judge a tecmo job today; waiting for the scheduler
   wave leaves wave 2 and 3 runs unjudged. A vibes-scheduler job spec for the stage path wraps it
   in `host-core sample`; the per-source steps call `Progress`. Its first 5090 smoke is the first
   live check of host-core's Linux readers (vibes-model `261210-host-core-job-telemetry`).
5. **Resume.** Per-source skip in links, mentions, chain-groups, chain-questions, packets; the
   "kill at 90%, rerun" fixture proof.
6. **Ratings path after Milestone B says what survives.** tecmo's ratings-v6 session retires
   `packages/production-ratings` and the legacy cascade (tecmo
   `261210-tsb-ratings-model-package-and-legacy-retirement`, pass 5): versions, `FRESH`'s
   retirement and the ratings job spec go on the steps that survive it, not on code about to go.

Done when: items 1-5 for the stage path, the two dry-run plans in the ticket, and the ratings path
items ticketed against Milestone B.

**Status 2026-12-10:** items 1-2 done (tecmo `cc5e3939`, `e6e90b5f`); item 5 done for the stage
side (`57b5b5f7`..`6cab915c`: per-source resume markers in `stage-receipts.source_resume`, links,
links-all, mentions, chain-questions, chain-groups, all reporting `Progress`); item 4's spec is
written (`tools/rented-gpu/jobs/stage-path.json`, `MODE=backfill|dry-run|run`, `vibes-scheduler
doctor` ok, `99550cf4`) but has not run. **Item 3 grew a step:** the overnight run's
`stage-path.json` has no receipt on any of its 13 steps, so the backfill (`MODE=backfill`) is what
actually closes the hole for the next delivery; versions alone reuse nothing without it. Item 3 is
one host trip: snapshot (needs a clean code tree in tecmo; the other session's ratings and TS-test
migration is in flight, so the trip waits for a quiet moment there) → backfill → dry-run all-reuse
→ dry-run with one bump. Left: item 3 and 4's run, stage `claims` resume (manifest-row count, no
input key), item 6.

### Wave 3 — Size every GPU job on free VRAM (tecmo, football-scans)

- tecmo: `map_sources` callers pass `vram_share` or call `host_core.gpu_parallelism`
  (`span-models/item_linker/serve.py`, `chain-model/annotator/decide.py`,
  `scouting-report-mining/stage_c/identity_fill.py`); `maverick_coref_run.sh:11` reads
  `memory.free` (it reads `memory.total`); `linker_stage_d_build14_run.sh` gets the free-VRAM
  check; `source_pool.vram_share` calls host-core rather than doing its own arithmetic (H1).
- football-scans: replace `tools/rented-gpu/jobs/gpu_vram.py` and the bash check in
  `region_v23_train_run.sh` with `host-core gpu-parallelism` (rented-gpu declares host-core);
  close `261120-rented-gpu-oom-beside-region-job` if admission covers it (a chunk waits rather
  than OOMs).
- Done when: no job launcher in either repo reads `memory.total` or hard-codes a GPU worker
  count without a comment saying why.

### Wave 4 — The scheduler watches every run (vibes-repo `packages/scheduler`, host-core)

Ticket: vibes-repo [261211-standards-scheduler-job-health](261211-standards-scheduler-job-health.md)
(items W1-W6 there). Rewritten 2026-12-11 for what waves 2-3 changed: tecmo's stage and ratings
run scripts already wrap themselves in `host-core sample` and run `job-doctor` (wave 2); host-core
0.6.1 scopes GPU readings to the job; football-scans' region job sizes through host-core.

- W1 **Sample every job by default**: the driver wraps `run.sh` in `host-core sample` from a
  host-core install the host config names (not the job's venv); a spec opts out with
  `"telemetry": false` and a reason, or `"self"` when its run script samples itself (tecmo's two,
  until they drop their wrapper).
- W2 **Judge at the end**: `pull` runs `job-doctor` and keeps `job-doctor.txt`; `status` shows a
  running job's sustained signatures with the recovery row.
- W3 **Trust ladder** (S4, S5): `job-trust.json` per spec, `run --mode smoke|burnin|full`, a full
  run of an untrusted spec needs smoke and burn-in records or `--skip-ladder "<reason>"`
  (provisional hard gate, 2026-12-10).
- W4 **Plan check** (fourth review, 2026-12-11): a spec may declare a `plan` command (a dry-run);
  the driver runs it first, keeps its output with the run, and `run` stops when it says nothing to
  run. The stale-store guard itself lives with the runner that knows products (tecmo
  `stage_path`/`ratings_path`): a step to run refuses to write into an existing recipe-named
  product whose recorded inputs differ from this run's (tecmo ticket item, below).
- W5 **`gpu_pool` to host-core** (third review (c)): free-VRAM worker sizing plus the per-worker
  cap as one host-core helper; tecmo's `tecmo_stage_receipts.gpu_pool` becomes a re-export, then
  goes.
- W6 Release scheduler and host-core (the changelog picks versions); bump consumers with the fixed
  `repo-doctor pin` (moves overrides too).
- Done when: one real football-scans job and one tecmo job each run smoke, burn-in and full
  through `vibes-scheduler` with telemetry, `job-doctor` green at finish and a trust record; the
  tecmo stale-store guard has a test.

### Wave 5 — The long tail, by value (after the exit test)

- `.local` SWR hot-cache helper (host-core: plumbing), then the cold `.archive` readers that
  `disk_hammering` flags move onto it.
- Throughput: tecmo `261207-batched-inference-by-default` and `261207-parallel-sources-by-default`
  (GPU ≥ 70% on stage and ratings steps); the telemetry from wave 4 is the measurement.
- Launcher: tecmo `261116-gpu-host-tecmo-jobs` S-1/S-2 remainders; football-scans
  `261120-rented-gpu-share-weights-across-chunks`.
- H2: vibes-model `261207-cascade-planning-shared-tooling` (waits on wave 2 by its own terms).
- Data releases and model compliance (not job health; stay on their own tracks, listed so nothing
  is lost): tecmo `261130-model-packages-compliance`, `261206-label-datasets-off-the-archive`;
  football-scans `261204-block-store-vibes-store-adoption`; vibes-model
  `261205-model-package-data-releases`, `261130-host-core` follow-ups; vibes-repo
  `261205-skills-vibes-store-data-releases`.

## Domain review after wave 2 (2026-12-10, with the Paddle 1.8 rebase in view)

**The one pattern behind every wave 2 surprise: a step's real inputs and its key disagree.**
The overnight run had no receipts; backfill skipped named products; identity reads mutable
candidate data keyed by a hand-typed string; the host overlay replaces pins the snapshot carries.
Each is a step reading something its key does not name. The rule that settles them:
**released, immutable assets may be keyed by version name** (a documents release, a contexts
product, a model asset: they are verified against a sha manifest when opened), **mutable state is
keyed by content** (anything under `.local/` or host state: the person directory,
unified-player-data, the crosswalk, an overlay). `corpus`, `stage`, `views` and `chains` pass;
`directoryVersion` fails. This goes in `stage-receipts` docs and job-health.md (Stage 0 review
question: "which of this step's reads are mutable, and are they keyed by content?").

**Mixed**
- M3 **delivery profile mixed into launch scripts.** The Stage D.1 arguments (corpus, chains, four
  model paths, directory version, contexts, page league) live in `stage_path_run.sh`, the retired
  `run_claims.sbatch`, and tonight's bump script: three copies. A checked-in profile
  (`tools/corpus-build-snapshot/profiles/stage-d1.json`, host paths resolved from asset records)
  read by the spec and the CLI makes a delivery one file; the Paddle 1.8 rebase is then a new
  profile, and its diff against D.1 is the reviewable change.
- M4 **asset pins mixed with host state.** The snapshot copies `stage-d1-state/external-assets.json`
  over the committed file. Fix: the overlay lists only the pins it changes and is merged.

**Hidden**
- S6 **identity's candidate data** (wave 2 item 7): key on `candidate_cache.fingerprint`.
- H7 **the reads doctor nobody has.** Every hidden input so far was found by a person reading code.
  One smoke run with file-open tracing (`strace -f -e openat` on Linux, or an audit hook in Python)
  lists what each step opened; the doctor diffs that against READS and flags mutable reads keyed by
  name. Cheap once, and before the Paddle rebase it is the difference between trusting reuse and
  hoping.
- H8 **tests that skip the entry point.** The backfill test called `backfill()` without what
  `backfill_main` must supply, so it passed on the bug. Rule for test-doctor: a job's test goes
  through the function the job's command calls, with the same arguments the command builds.

**Shadow (named for the rebase, not built now)**
- S7 **source-level reuse across runs.** Reuse today is per step: a new corpus reruns every
  source. The Paddle 1.8 rebase will change some sources' documents and not others (and the D.1
  sidecars already showed additive changes). `source_resume` already keys each source's output on
  its inputs inside one run; the same key across runs (take an unchanged source's shard from the
  prior run) turns a rebase from a full rerun into a rerun of what moved. This is the biggest
  saving available for the rebase and is the shape `rig-core` `carry.py` already has for layers.
- S8 **the cross-repo cascade.** A Paddle rebase starts in football-scans (OCR → block types →
  regions → documents → contexts) and ends in tecmo (stage path → ratings). Each side has its own
  reuse (`rig-core` carry, tecmo `stage-receipts`), joined by hand through release names. The plan
  for the rebase is one dry-run per repo whose inputs are the other's release manifests: vibes-model
  `261207-cascade-planning-shared-tooling`. Promote `step_reuse` and `source_resume` to vibes-model
  when football-scans is their second user, which the rebase makes it; not before.

**Plan changes**
1. Wave 2 adds: item 7 (identity fingerprint, before v7), M4 (overlay merge, before v7), the
   mutable-vs-released rule in docs (quick).
2. Wave 2 or 3, before v7 if cheap: M3 (delivery profile), since v7 is the next delivery.
3. Wave 5 gains a **rebase readiness** group, done before the Paddle 1.8 rebase is scheduled, not
   now: H7 (reads doctor), S7 (source-level reuse across runs), S8 (cascade dry-runs across repos,
   engine promotion to vibes-model).
4. H8 goes to vibes-repo test-doctor as a rule (quick).

## Exit test (when this umbrella closes)

The next real tecmo corpus delivery (stage path or ratings path) runs through `vibes-scheduler`
with: its `--dry-run` reuse plan in the ticket showing only changed steps, smoke and burn-in
records, telemetry with progress, job-doctor green at finish, and GPU steps admitted on free VRAM.
Waves 0-4 done; wave 5 items each have an owner track and a place on a board.

## Log

- 2026-12-10: filed from the owner's handoff notes; state verified against the code (lead).
- 2026-12-10: domain pass (owner's mixed/hidden/shadow ask): job telemetry and progress (S1, S2)
  had no contract, so they move ahead of reuse as wave 1; job identity and run modes (S4, S5) are
  named for the scheduler wave; the one-tag pin convention (H3) is settled in wave 0. Waves
  renumbered 0-5.
- 2026-12-10: wave 0. vibes-repo PR #214 (skills 0.17.1: job-health codes, `rig_core.bounded`);
  football-scans on skills 0.17.1 and rig-core@0.20.2, green; tecmo on skills 0.17.1, vibes-model
  repin waiting on football-scans' next release (H4). Both ceremonies first stopped on a GitHub
  `gh pr create` failure (GraphQL and REST, about 17:15Z, status page green); a retry a minute
  later worked. vibes-flow behaved: its "done" line before the PR is ADR 0004, and it exits 1 on
  the failure (an exit 0 seen here was a `| tail` in the lead's own command).
- 2026-12-10: wave 1 released (host-core@0.6.0). Two findings in the wave 0 read went into it:
  "sustained" was a sample count (6 s on tecmo's 2 s samplers) and the CLI could not take a
  baseline.
- 2026-12-10: wave 0 done. football-scans released (PR #22: block-store 0.7.1, embeddings 0.3.3
  with no vibes-model tags), then tecmo repinned in one step (`a2bf7e3a`, rig-core@0.20.2, host-core
  0.6.0). `repo-doctor pin --latest` could not see the new football-scans tags (named them with
  `--tag`) and missed `article-corpus` again; both in 261210-standards-repo-doctor-pin-sets.
- 2026-12-10: what waves 0-1 changed in the plan. (a) Telemetry adoption moves up: tecmo's job
  samplers write a format `job-doctor` cannot read, so wave 2 wraps the stage path in
  `host-core sample` through a checked-in job spec (H6) rather than waiting for wave 4, which now
  makes the wrapper the default. (b) Version adoption must not move keys (wave 2 item 1). (c) New
  hidden domains H5 (`resource_admission.py`) and H6 (hand-launched deliveries). (d) Cross-repo
  release order: a vibes-model bump flows vibes-model → football-scans release → tecmo; H4 removed
  the forced coupling for block-store and embeddings, but tecmo's football-scans pins still move
  only when football-scans releases. (e) `job-health.md` now names the commands (`host-core
  sample`, `--envelope-out`, `--baseline`). Loose ends, each with a home: tecmo AGENTS.md fixed
  (`d8f36eca`); a `-n auto` flake in tecmo's stanza chunk cache test logged for tecmo
  `261210-ci-speed`; tecmo hook file-size errors belong to the session editing those files.
- 2026-12-10 (wave 2, learnings that move the plan): (a) the overnight stage-path run holds no
  receipts, so backfill is a required step of item 3, not optional; (b) the per-source resume could
  not use the manifest-row skip the survey proposed: the products live in recipe-named corpus
  folders shared across runs and two manifests carry no input shas, so a row skip would reuse
  another run's output; a keyed marker (`source_resume`) is the shared mechanism now, and it is the
  candidate for host-core/rig-core's resume primitive once a second repo needs it (wave 5, with
  `261207-cascade-planning-shared-tooling`); (c) the stage-path spec reserves the GPU in every
  mode, though backfill and dry-run are CPU minutes: the scheduler has no per-mode resources, a
  small S5 (run modes) gap to fold into wave 4; (d) tecmo's `steps-resume` ticket named the wrong
  package for the fills (person-claims, not scouting-report-mining); corrected there.
- 2026-12-10 late (lead, after the stage-d roster rebase session's handoff): no plan change. Its tables-v1
  sidecar and Step A (directory refresh, unified-player-data, season-facts on the Mac) do not touch
  what the backfill keys on: the run's own recorded plan plus host-side files (finder, linker,
  chain model, identity model, page league) and `TECMO_IDENTITY_BUILD`. "Invalidated zero steps"
  is true only in that sense: the overnight run has no receipts yet. Trip trigger loosened: the
  snapshot needs a clean pushed commit, not a merge to main; plus Slurm 2160 finished. Check on the
  trip: identity is keyed on the `directoryVersion` string (3b5c4b0db50a), not the directory
  file; if identity_fill does not refuse a directory whose content differs from that version,
  the directory is a hidden input (declare it as a `files` digest). Exit test aligned: the ratings
  v7 rebuild on pure Stage D data is the umbrella's first real delivery through the whole ladder.
- 2026-12-10 23:05 (wave 2 proof, tecmo branch `chore/job-health-wave-2-proof`): **item 3 done on
  the 5090.** Backfill wrote receipts on all 13 steps of the overnight run; dry-run at head
  `13 reused, 0 to run` (the route steps alone were 10.9 h); with `chain-decide` at version "2":
  `6 reused, 7 to run`, exactly the step and its readers. Details and both plans: tecmo
  `261207-stage-and-ratings-path-reuse-unchanged-steps`. Item 4's spec ran (backfill and dry-run;
  `run` mode not yet). Learnings that move the plan:
  (a) the first backfill recorded no digests for named corpus products and its test encoded that
  (fixed: backfill refuses without a product resolver; a test runs the host case);
  (b) **hidden input S6: identity's candidate data** (person directory, unified-player-data,
  crosswalk) is read but keyed only on a hand-typed `--directory-version`; the roster rebase just
  changed both for ratings v7, so reuse would keep stale identity answers. New wave 2 item 7,
  before the v7 run: key identity on `candidate_cache.fingerprint`. Same class as H6's overlay
  finding: a file the step reads that the key does not name. Wave 5 candidate: a doctor that lists
  each step's opened files against its declared reads (one smoke run with file tracing);
  (c) host-core's GPU readings are host-wide, so a CPU job beside a GPU job is blamed for it
  (vibes-model `261210-host-core-job-telemetry`); fix before wave 4 judges runs by `job-doctor`;
  (d) per-mode resources closed in tecmo with a CPU-only plan spec (`stage-path-plan.json`), not
  waiting for wave 4; the scheduler verifies declared outputs as folders, which the spec now does.
  Left in wave 2: item 7 (identity fingerprint), the host `external-assets.json` overlay (merge
  the D.1 pins, do not replace), stage `claims` resume, item 6 (ratings path, Milestone B is
  closing now).
- 2026-12-10 23:25: review quick fixes 1-5 done. tecmo (`chore/job-health-wave-2-proof`): identity
  keyed on `identity_inputs()` (wave 2 item 7, S6 closed); overlay merges by name and drops a
  documents-family pin from another stage (M4 closed); delivery profile `profiles/stage-d1.json`
  read by the job (M3 closed). vibes-repo: the keying rule in job-health.md Stage 0, "test the
  path the command takes" in test-doctor (H8 closed). Live dry-run: `8 reused, 5 to run`, identity
  onward rerunning once on its newly declared inputs. Wave 2 left: stage `claims` resume, item 6
  (ratings path), and moving the documents env overrides into the profile. Next by the plan: the
  host-core GPU attribution fix, then wave 3.
- 2026-12-10 23:35 (review of the review fixes): (a) **plan change: the delivery profile owns its
  asset pins and env overrides; the host overlay retires.** One delivery is today three places:
  `profiles/stage-d1.json` (arguments), the host-only `stage-d1-state/external-assets.json` (pins,
  never committed) and `stage_path_run.sh` (`FOOTBALL_SCANS_DOCUMENTS`, `..._CONTEXTS`). Folded,
  a delivery is one reviewable file; v7's documents-stage choice (D.1, or 11-25 where tables-v1
  exists) lives in its profile; the Paddle 1.8 rebase is a new profile. Before the v7 run, after
  the host-core fix. (b) the overlay's family rule is a name prefix (`football-scans-document-*`):
  pins should declare the documents stage they belong to (rebase readiness, with S7/S8).
  (c) `identity_inputs()` is a third hand-kept description of identity's reads beside the
  candidate cache fingerprint and the id bridge's mtime stamp: H7 (reads doctor) is what keeps it
  honest; the candidate cache could key on the same list later. (d) process: commit the
  dependency before its caller (one commit on the tecmo branch does not stand alone).
- 2026-12-11 00:05 (wave 3 landed in code; tecmo `chore/job-health-wave-2-proof`, football-scans
  `fix/tables-self-header-and-hygiene`): host-core 0.6.1 (GPU scope, PR #107, proven live: a
  CPU job beside a GPU job reads `gpu_scope: none`, the GPU job `job` with its own VRAM). tecmo:
  one sizing helper `tecmo_stage_receipts.gpu_pool` (host-core `gpu_parallelism` +
  `gpu_memory_fraction`) in the three producers (route 8600, chain-decide 8192, identity-fill 4096
  MiB per worker, each owned by its producer); the stage path's own cap is gone (it sized twice);
  maverick and build14 size on free VRAM through `host-core gpu-parallelism` (maverick keeps its
  shard count on resume and runs shards in waves). football-scans: region seeds through
  host-core's CLI; Marker's `gpu_vram.py` kept as Marker's own thin-client cap, documented (vLLM
  claims the GPU first, host-core's reserve would refuse a pool that runs today). Policy change:
  free VRAM below one worker plus the 4 GiB reserve now refuses where it ran one worker before.
  Learned: (a) **the consumer decides the vibes-model set by `override-dependencies`**: football-scans'
  git packages resolve their workspace siblings through its root, which names its own vibes-model
  tag, so H4's fix alone still forced lockstep releases (cross-repo skill updated); `repo-doctor
  pin` should move the overrides with the pins and still misses tecmo `article-corpus`
  (`261210-standards-repo-doctor-pin-sets`); (b) the region job uploads vibes-model's sources from
  the sibling checkout, not the pinned tag: a hidden input (rebase readiness, with H7);
  (c) stage-receipts imported host-core undeclared (declared now). Wave 3 left: a sampled GPU run
  on the 5090 with the new snapshot (first sustained-signature check), which rides on the next
  real stage-path job. Next: the delivery profile owns pins and env, then wave 4.
- 2026-12-11 00:30 (lead; **third domain review**, after wave 3, the repin and the profile owning
  its pins): the delivery profile now holds flags, `env` and documents `assets`
  (`tecmo_local_paths` `OVERLAY_ENV`, merged by name in the one asset resolver; the contexts and
  tables readers moved onto it). Retired: the 5090's `stage-d1-state/external-assets.json` and the
  snapshot's merge (removed on the host, content committed in `profiles/stage-d1.json`). Proven:
  snapshot `35b556bf4cc5`, dry-run against the overnight run `8 reused, 5 to run`, the same plan
  as before the move (route reuses, so D.1 documents and contexts resolve from the profile).
  The family rule is now declared: a pin bound to a documents stage carries `stage`, and the
  resolver drops it when that differs from the documents version (was a name prefix; review 2 (b)).
  Findings:
  (a) **Keys name locations.** The stage path's plan records host paths (`views`, `weights`,
  `chainModel.dir`, `identity.model`, `pageLeague`, `identity.inputs`), so moving `GPU_ROOT`, or
  planning on another host, changes every key though no input changed. Rule from review 1
  extended: a key names a release (version or manifest sha) or a content digest, never where it
  sits. Not quick: changing plan fields rekeys all 13 steps, so it needs a rekey path (backfill
  rewrites receipts under the new key scheme when the output digests verify) instead of a
  recompute. Rebase readiness, S9; ride the next run that reruns anyway.
  (b) **One value, two copies, again**: the overlay hash lived in the snapshot's setup and run
  scripts; retiring one copy failed the next build. The job-health Stage 0 review should grep a
  retired name across the job's scripts (small, with H8).
  (c) **Mixed domain: `tecmo_stage_receipts` holds the source pool** (`map_sources`, and now
  `gpu_pool`), which is execution, not receipts. football-scans sizes region seeds the same way
  through the host-core CLI, so pool sizing has two users: `gpu_pool` belongs in host-core
  (next to `gpu_parallelism`). Fold into tecmo `261130-receipts-and-reuse-domain`; move with
  wave 4, which touches host-core anyway.
  (d) **The asset overlay is Python-only** (`tecmo_local_paths`); the TS resolver does not know it.
  No TS reader runs under a delivery today; a TS tool that reads documents on the 5090 would read
  the committed pins. Noted in `local-paths/docs/external-assets.md`.
  (e) **Pins**: `repo-doctor pin` missed tecmo `article-corpus` a third time and does not move
  the new override lines. Fixing now, before wave 4 bumps the pins again
  (`261210-standards-repo-doctor-pin-sets`).
  Plan: wave 2's open items next (stage `claims` resume; item 6, the ratings path reuse, which v7
  needs), then wave 4 with (c). Rebase readiness gains S9 (a).
- 2026-12-11 08:00 (lead, wave 2 item 5 finished; **red caught before a delivery**): stage `claims`
  resume done, and it exposed a worse hole. The identity products (fill, merge, evidence) and claims
  are corpus product folders named by recipe, and the recipe named the identity data by a hand label
  (`--directory-version`). The roster rebase changed the data, not the label, so the v7 run would
  have recomputed identity and then kept the old answers: merge keeps documents it holds, evidence
  and claims skipped sources whose row counts matched. Fixed in tecmo (`8c7cd452b` and two
  before): the identity data version is a content digest the plan computes and the producers
  receive; claims and evidence resume on input-keyed markers. Dry-run unchanged (8 reused, 5 to run).
  **Lesson (a new Stage 0 check, H9):** a producer that writes into a folder that outlives a run
  (named by recipe, not by run) must name it by what it read, or check what it read before it
  resumes, keeps or merges. Review 1's rule was about reuse keys; the same rule applies to product
  names and resume checks. Two more such stores are worth a look before Paddle 1.8: the links and
  chain-groups product names (recipe hashes of arguments; their per-source markers are safe, the
  folder name is not if weights change under one registry version), and S9's location-keyed plan.
  Wave 2 left: item 6 (ratings path).
- 2026-12-11 08:40 (lead, wave 2 item 6, the ratings path): H9 swept there too. The ratings
  `fill` (`claim_ledger_fill`) skipped sources by row count in a recipe-named folder: now on
  input-keyed markers (`187eb64b4`). Ratings steps declare version "1" with the keying rule in
  `ratings_path_reuse` (`6a1d4dd3a`); `FRESH` already keeps resumable steps' folders when their
  input key matches. **One delivery, one profile**: `profiles/stage-d1.json` now holds shared
  flags (`--corpus`), `env`, `assets`, and a section per runner (`stage-path`, `ratings-path`);
  `delivery_profile.py` is shared (`f461a58da`). Ratings runs from checked-in specs under the
  sampler (`ratings-path.json`, `ratings-path-plan.json`, `ratings_path_run.sh`, `ca2e011fc`),
  replacing `stage-d1-overnight/run_ratings.sbatch`. The overnight ratings run already has
  receipts on all 13 steps (no backfill needed). Left: the host proof (snapshot, then dry-runs:
  ratings against the overnight ratings run, stage path unchanged), waiting on another session's
  uncommitted root `pyproject.toml`.
- 2026-12-11 09:10 (lead): **wave 2 done.** Ratings path proven from its checked-in spec
  (snapshot `14cd45172606`): dry-run against the overnight ratings run `13 reused, 0 to run`;
  stage path `8 reused, 5 to run` (identity's new inputs, once). The first ratings dry-run caught
  a real mutation: a hand-written A/B sbatch's `ln -sf` (no `-n`) wrote a link into the frozen
  combine eval base through a directory link; removed, and the base is read-only on the host.
  **Lesson (H10, Stage 0):** frozen inputs on a host are read-only (`chmod -R a-w`), so a stray
  write fails at once rather than showing up later as a changed key; and hand-written job
  scripts are where it happened, again (the A/B is the next to move onto a checked-in spec).
  Next: wave 4 (the scheduler samples and judges every run; `gpu_pool` moves to host-core).
- 2026-12-11 09:30 (lead; **fourth domain review**, after wave 2's close). The theme of the last
  three finds (hand directory label, recipe-named folders trusted by row count, a frozen input
  written through a link) is one shadow domain: **trust in a store's contents was implicit**. A
  key, a name, a resume skip or a read was trusted because of where data sat or what it was
  called, not what it was. Sweeps: (a) row-count skips left in tecmo: `stage_c/links_delta.py`
  and `stage_c/links_fill.py` (legacy Stage D linker jobs `linker_stage_d*_run.sh`, not in a
  delivery) and `chain-model annotator/fill.py` (no live caller): fold into the v8.2 retirement
  tail (retire, or move onto markers if a job still runs them); identity fill's skip is
  run-scoped. None in football-scans. (b) 11 more frozen input sets on the 5090 were writable:
  now read-only (`docs/core/gpu-host.md`, "Frozen inputs are read-only"). (c) One `ln -sf` on a
  file in football-scans' LiLT job: harmless. (d) **v7 readiness gap**: the ratings path does not
  carry the v7 recipe (`--veteran-gap`, `--admit-extra-labels`, ledger v3) the A/B proved, so the
  v7 delivery would go by hand again; handed to the ratings-v7 session in tecmo's log: flags in
  the plan and keyed in READS, a `ratings-v7` profile, dry-run through the `-plan` specs.
  **Plan:** no reorder. Wave 4 goes ahead (scheduler infra, independent of v7's inputs); the v7
  readiness items run in the ratings session alongside. Wave 4 gains one item: the scheduler's
  smoke/burn-in run reports a **plan check** before any delivery (`--dry-run` plan attached to the
  run, and a refusal when a step to run writes into a recipe-named product that the plan did not
  rename), so the next stale-store case is caught by a tool, not by a reader. Rebase readiness
  keeps S9 (location keys) and H7 (reads doctor); H7 is the general answer to "implicit trust".
- 2026-12-11 12:00 (lead): **handoff: where the burndown stands.** Waves 0-4 are done and on
  `main` in all four repos (tecmo PR #34, football-scans #35, vibes-repo #241-#246, vibes-model
  #107/#109). Every 5090 job is sampled and judged (scheduler 0.11.1, host-core 0.7.0 installed
  on the host as a uv tool from a wheel built at the tag); tecmo's stage and ratings paths reuse
  unchanged steps, resume only on matching inputs, and climb the trust ladder (smoke, burn-in,
  full). **Open, each with its owner and trigger:**
  1. **Exit test.** One real delivery through specs + ladder + job-doctor. tecmo's half moved off
     Ratings v7 (owner hold: bank coreference and identity on D.1 and the cascade cleanup, then
     one delivery); it is that batched delivery, whose agent runs its dry-run first. v7's readiness
     is banked in tecmo `261211-ratings-v7-delivery-readiness`. football-scans' half is its next
     new 5090 job after adopting the ladder.
  2. **football-scans ladder adoption** (scheduler 0.9.0 -> 0.11.x, `modes` on recurring specs):
     after the palette bulk series (tecmo's appearance-qwen4 session) ends; that session's palette
     specs need `modes` or `ladder: false` when its worktree merges onto 0.11.x.
  3. **Wave 5** (throughput, SWR hot cache, launcher remainders, cascade tooling) and **rebase
     readiness** (reads doctor H7, cross-run source reuse S7, cross-repo cascade S8, location keys
     S9): by value, rebase items when the Paddle 1.8 rebase is scheduled. Five hidden inputs were
     found by reading code; the reads doctor is the top rebase item.
  Nothing needs an agent watching it: no job is running, no hold is open.
- 2026-12-11 12:15 (agy, unblocked Wave 5 + rebase-readiness burndown):
  - **H7 (reads doctor) done & wired:** shipped in `host-core@0.8.0` (`rig-core@0.22.3`, vibes-model
    PR #110: `reads_trace` audit hook + strace parser, `reads_doctor` `undeclared_read` /
    `mutable_by_name` / `unused_declared`, `host-core reads-doctor` CLI); wired in tecmo
    (`tecmo_stage_receipts.reads_audit`, `tools/corpus-build-snapshot/tests/test_reads_doctor_smoke.py`).
  - **H2 / S8 (cascade comparison) done:** code-verified in vibes-model
    `261207-cascade-planning-shared-tooling` (PR #111). Keep `step_reuse` in tecmo, `cascade_plan`
    in football-scans, and `rig_core.carry` in vibes-model; moved `jobs/embed_reuse.py` into
    `football-scans` `packages/embeddings` (`embeddings.reuse`, removing `cascade_plan.py`'s
    dynamic `importlib` load).
  - **S7 (cross-run source-level carry) contract shipped:** `source_resume.clear()` had been
    discarding per-source `(input_key, sha256)` proofs at finish (shadow domain). Shipped unified
    `host_core.source_carry` (`host-core@0.9.0` / `rig-core@0.22.4`, vibes-model PR #111:
    `mark_source`, `finished_source`, `finalize_provenance` -> `source-provenance.json`,
    `plan_source_carry`, `carry_source` for file and directory shards) and backed tecmo's
    `source_resume` with it.
  - **football-scans ladder prep & hidden domain:** audited all 180 JSONs in `tools/rented-gpu/jobs/`
    (`261211-scheduler-ladder-adoption`): only ~16 active recurring Project 23 specs need `modes`
    and 27 utility/smoke specs need `ladder: false` when `vibes-scheduler` bumps `0.9.0 -> 0.11.x`
    after the palette series ends (~130 historical/RunPod specs + 7 non-scheduler configs stay out
    of the ladder PR). Found **88 of 173 specs** uploading `../../vibes-model` from the sibling
    checkout instead of the pinned tag (strip before Paddle 1.8 with the 5090 Python 3.13 env
    rebuild).
  - **Throughput note:** `tecmo` `item_linker/batch.py` already batches all 5 heads into a single
    `.cpu().tolist()` transfer; remaining throughput work is measuring full-run GPU% from Wave 4
    telemetry on the next delivery.
  - **Left:** (1) wire `finalize_provenance` in tecmo's 6 `source_resume` producers; (2) trigger-gated:
    football-scans `0.11.x` ladder PR + exit test (after palette series), tecmo exit test (batched
    coref + identity + v7 delivery), and S9 location-free keys (ride on next rerun).
