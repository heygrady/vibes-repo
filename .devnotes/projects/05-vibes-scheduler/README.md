# 05: vibes-scheduler, portable jobs across machines

Track: [standards](../../tracks/standards.md). Ticket:
[261108-standards-vibes-scheduler](../../tickets/closed/261108-standards-vibes-scheduler.md).
Status: **phase 1 started 2026-11-08 on the owner's word; the seven decisions are provisional.**
Owner, 2026-11-08: "This makes sense. I think we start on it. I have not reviewed the seven
decisions and we should proceed provisionally and check if things seem fishy or short-sighted.
This is the same principle as interpreting intent because the task writer was by nature not
investigating the domain space and hidden and shadow and mixed domain issues should be expected
and corrected." Each decision below takes the plan's recommendation provisionally, with a note
on whether the work held it or changed it, and why. Phase 1 runs in football-scans
(`.devnotes/tickets/open/261108-repo-scheduler-phase-1.md`); what it found is in
[phase-1.md](phase-1.md).

## Why

The owner, 2026-11-08, verbatim:

> We should be utilizing the 5090 for anything heavy and put portability to the 5090 on the
> roadmap so that jobs there are not blocked by a technicality. It has more CPU, more memory and
> more GPU than this machine and is preferred for any long job. I feel like we need a
> vibes-scheduler with guides for local mac, tailscale-like, runpods-like using tailscale and
> runpod as the supported options but admitting that vast.ai exists as does cloudflare and aws
> and github and many other places we run our code. Our code is made to be runnable in ci for
> tests and building. Our 5090 should be runnable for our jobs. We need policy for: syncing large
> assets -- the pdf corpus is synced there I believe and this can be formalized more; syncing
> required datasets; syncing generated assets. A statement like 'must run local because archive
> isn't on 5090' tells me there's a shadow domain and a hidden domain. There's a resource that
> lives on archive and has not portability policy covering it. It might be off policy in other
> ways too, such as being versioned on hf or being documented generally. The 5090 is always
> faster and we should prefer it. The barrier is making it easy to schedule jobs and being able
> to write portable jobs that run local or on tailscale or on runpod based on your mood at the
> moment rather than some invisible constraint. We should have the freedom of choice and the
> 5090 tailscale is an opportunity to schedule what we need. And also those same principles
> should apply on this machine. We need whatever slurm and podman are doing for us figure out on
> this machine and the 5090 and runpod with a recipe that is able to respect boundaries and also
> use the resources efficiently.
> - runpod: try to maximize it by the minute. bootstrapping the pod is valuable time wasted
> - tailscale: set it up as a comfy home. this is a portable place that we can set up properly,
>   jobs should have the context they need
> - local: memory is a major constraint and so is hard drive space. This machine is suffering
>   and needs relief.
> - archive: a slow usb hard drive I'm using to keep this machine alive. It's very slow
> - ci: a good showcase of our portable principles. In there we have externals managed by yarn
>   and uv, does not connect to other stores, github only.
>
> The job runners we care about are 5090 jobs that we could run locally or on a runpod. We are
> not considering the runpod in scope for now but we have used runpod before the 5090 existed
> and the 5090 won't last forever. Running locally is fine and we should use the resources. This
> is the main task of this local computer. But also this is a personal laptop and we're not
> trying to max it out or crash it. 5090 running at 99% is good. Local running at 99% is
> scheduled or a mistake. Local should be given a modest load with memory headroom, etc. The
> bigger point is that we don't currently have a coherent policy here or standard tooling and
> that's an oversight on my part. We should try to get this aligned. Obviously keep using this
> machine as you have been but larger runs on the datasets should be portable to the 5090.

## The question

What does a job need so that where it runs is a choice, not a constraint? Three things, and
today each exists in pieces:

1. **A place to run that knows its budget**: local, the 5090, RunPod, CI, each with a stated
   character and a guard. [environments.md](environments.md).
2. **One job spec that runs on any of them**: inputs, outputs, env, resources, smoke.
   [job-contract.md](job-contract.md).
3. **Every input the job reads has a home, a version and a sync rule**, so no target lacks it
   by accident. [assets.md](assets.md).

The inventory of what pins jobs to the Mac today, each named as a shadow or hidden domain with a
proposed policy, is [inventory.md](inventory.md).

## Method

Read only, 2026-11-08 afternoon: football-scans `tools/rented-gpu/` (`gpu_host.py`,
`hosts.json`, `marker_queue.py`, `rented_gpu.py`, `pod_watchdog.py`, the 70-odd job files and
setup scripts, both Containerfiles, the README), its `vibes.json` and the environment plans in
its model packages; tecmo-super-bowl's `.devnotes/primers/gpu-host-primer.md`, its ledger lines,
`resource_admission.py`, `docs/storage.md`; vibes-model rig-core (`shell.py`,
`asset_commands.py`, `weights.py`, `lineage.py`) and the `model-package` skill's environments;
vibes-config (TS and Python). On the 5090, read only: `gpu_host.py status`, `ls` and `du` of the
job roots, the host's own `~/AGENTS.md` and `~/JOBS.md`, `sinfo`. Nothing was submitted, started
or stopped.

## What we found, in one paragraph

The 5090 already works well as a worker: `gpu_host.py` ships a job file, Slurm queues it, Podman
gives it system packages, `shared/` keeps venvs and weights warm, and 30-odd football-scans runs
finished there this week. What is missing is everything *around* the job. The corpus got there
by one hand rsync on 2026-11-07 with no manifest; the block store (27 GB SQLite on the Mac's
internal disk) has no versioned copy anywhere a job could read; embeddings products, label
datasets and model weights are on the archive with no replica rule, and only one model is on
Hugging Face (`heygrady/best-blocks-model`: judge v5 and dataset v3, the 2026-11-08 pilot;
corrected after the draft said none) although the policy says every model's weights and label
datasets should be. So three model packages declare
`worker: "no-op: reads the block store and the archive on the owner's machine"`: honest no-ops,
but each one names a hidden domain. The Mac has a memory budget in `vibes.json` and no tool in
football-scans that enforces it (tecmo has one). And there are two copies of `gpu_host.py`
(tecmo's and ours) that already differ.

## The shape of the policy

- **Choice by default.** A job declares what it needs; a target either satisfies it or refuses
  with the missing piece named. No job is pinned to a machine by a path it happens to read.
- **Prefer the 5090 for anything long or heavy** (proposed: an estimate over 15 min, or over
  4 GiB peak, or any GPU job). Local stays for interactive work, small jobs and the single
  writer of the hot stores, under a guard.
- **Assets have one home and versioned replicas.** The archive is the record. A replica on a
  target is a cache of a named version, checked against a manifest, never edited in place.
  HF holds model weights and label datasets only; embeddings and other products never go there.
- **Outputs come home by version**: pulled, verified against their manifest, written to the
  archive, then the target's copy is cleaned on a retention rule. The Mac's internal disk is a
  staging area for small things only.
- **Caches are target-local and rebuildable**, keyed by input hash, with a size cap and a prune
  rule; they never sync.
- **One tool, later.** Phase 1 changes no tooling shape: it gives today's `gpu_host.py` the
  assets it needs. The scheduler package comes after, from the two `gpu_host.py` copies and
  tecmo's admission code, not from scratch.

## Roadmap

| Phase | What | Owner repo |
| --- | --- | --- |
| 1a | Asset manifests for the corpus and keyed pages; formalize the 5090 replica (the 2026-11-07 rsync) with a verify step | football-scans (corpus replica); tecmo owns the corpus itself |
| 1b | Block store snapshots: a versioned, read-only copy on the archive and on the 5090; jobs read a snapshot by version | football-scans (block-store) |
| 1c | Embeddings products and label datasets replicated to the 5090 by version (rsync from the archive) | football-scans (embeddings, page-skip, best-blocks) |
| 1d | Flip the worker no-ops in page-skip, block-type-model and best-blocks to `run` once their inputs are declared assets; first portable runs: a block-store build, a page-skip train, an embeddings run | football-scans |
| 1e | Outputs pulled straight to the archive (verified), not staged on the Mac; a retention rule for `runs/` on the host | football-scans (`tools/rented-gpu`) |
| 1f | A local admission guard in football-scans, from tecmo's `resource_admission.py` and `vibes.json` `local` budgets | football-scans, ported from tecmo |
| 1g | Model weights and label datasets pushed to their private HF repos (the off-policy gap) | football-scans models via vibes-model `assets push` |
| 2a | `packages/scheduler` in vibes-repo (`vibes-scheduler`): the job spec schema, the local and ssh+Slurm targets, asset manifests and sync, output pull; `vibes.json` gains `assets` | vibes-repo |
| 2b | football-scans and tecmo adopt it; both `gpu_host.py` copies retire | football-scans, tecmo |
| 2c | rig-core's `queue:<class>` dispatches through it (today it exits "the job scheduler is not built yet") | vibes-model |
| 3 | RunPod target: prebuilt image, a network volume holding asset replicas and venvs, per-minute discipline | vibes-repo (target), customers (images) |
| later | Others by need: vast.ai (RunPod-like), GitHub Actions as a job target for CPU builds, AWS, Cloudflare (app class, not a job target) | vibes-repo |

Phase detail, with done-when for each step: [roadmap.md](roadmap.md).

## Owner decisions this needs

**Provisional status (2026-11-08 phase 1, owner: "proceed provisionally and check if things seem
fishy or short-sighted"):**

| # | Taken provisionally | Held or changed |
| --- | --- | --- |
| 1 | prefer the 5090 over 15 min, over 4 GiB peak, or any GPU job | **Held.** |
| 2 | the Mac stays the store's single writer; full rebuilds run on the 5090 from versioned inputs | **Held, weaker.** Rebuilds there still need OCR run roots as assets (1c, not done). And the store's WAL took the internal disk under its floor twice today (22.6 GB: long readers held checkpoints). That argues for the alternative (the store's home on the 5090) more than the draft knew. |
| 3 | one shared asset root on the host | **Changed:** `~/gpu-jobs/assets/<asset>/<version>/`, not `<owner>/<asset>/<version>`. The owner lives in the registry (`assets.json` `owner`), not the path. Reason: ownership moves. The corpus moved to football-scans on 2026-10-28 while its files stayed in tecmo's cache, so a path keyed by owner would move every replica and break every job at each hand-over. Also found: `~/gpu-jobs` itself is tecmo's job root (its `runs/` and `shared/` sit there), a mixed domain. `assets/` sits beside them as a host convention. |
| 4 | HF for weights and label datasets now; the owner's call on a second copy of the rest | **Held, with a correction:** HF is not unused (best-blocks is there). The 5090 replicas (corpus, keyed pages, a store snapshot) are not a backup: the host's AGENTS.md says "No backups". |
| 5 | the background queue moves to the host as a self-resubmitting Slurm job | **Held, more urgent.** The Mac loop has held store connections for 6 h, one of the readers in the WAL red. Not done in phase 1. |
| 6 | `packages/scheduler` in vibes-repo | **Held.** Phase 1 code sits in football-scans `tools/rented-gpu` (`assets.py`, `job_spec.py`), a shadow of the scheduler until 2a moves it. |
| 7 | local budget: heavy at 2 GiB, two heavy slots, 6 GiB memory and 15 GiB disk free, 75% cores | **Held, short-sighted in one place:** job admission alone cannot keep the disk floor. The floor broke because a hot store's WAL grew, not because of a job's declared output. Added: a store-level WAL alarm, and a rule against long transactions ([job-contract.md](job-contract.md)). |

**Owner answers (2026-11-09), final:**

| # | Decision |
| --- | --- |
| 1 | **Confirmed:** prefer the 5090 over 15 min, over 4 GiB peak, or any GPU job. |
| 2 | **football-scans' call, not ours.** Writing on the 5090 "makes some sense", but "we need to be careful on the home for a critical db. I would prefer to figure this out with care." Moving the store's home to the 5090 is "fine for now but 5090 is a poor 'permanent' home." |
| 3 | **Confirmed:** one shared asset root on the 5090, keyed by asset (`~/gpu-jobs/assets/<asset>/<version>/`), owner in the registry. |
| 4 | **Confirmed:** "HF is the system of record for this, like GitHub holds the code." A second copy goes to the archive volume only if an asset needs one; HF is the industry standard. |
| 5 | **Confirmed, widened:** Mac jobs move to the 5090 by default. "Mac is slow and we need to debug why a job can't move and stop hammering the dev machine for jobs that run faster and better and more reliably on the 5090." A job that cannot move is a bug to find, not a reason to stay. |
| 6 | **Confirmed:** two domains, asset storage and job scheduling: two packages, possibly two repos later (the way vibes-model split off). |
| 7 | **Confirmed:** the local budget as held, plus the store-level WAL alarm. |

1. **The default rule.** "Prefer the 5090" as a threshold: proposed over 15 min, over 4 GiB peak,
   or any GPU work, unless the agent has a reason (interactive, needs the hot store's latest
   write, the 5090 is down). Or no threshold, and agents judge.
2. **Where the block store is built.** Proposed: the Mac stays the single writer for small
   loads and edits, and full rebuilds run on the 5090 from versioned inputs, writing a new
   snapshot that comes back to the archive. Alternative: the 5090 becomes the store's home and
   the Mac keeps a read copy, which frees 27 GB of internal disk. A big call; it changes where
   "the store" lives.
3. **A shared asset root on the host.** Today each repo has its own copy (`football-scans/shared/
   corpus`, tecmo's `shared/tecmo-archive`). Proposed: one `~/gpu-jobs/assets/<owner>/<asset>/
   <version>/`, read-only to jobs, written only by the owner repo's sync. The host is "shared by
   several people" (its AGENTS.md), so this is a host convention, not just ours.
4. **A second copy of the record.** The archive is one USB spinning disk and holds the only copy
   of the OCR outputs, embeddings and most label and model history (HF is unused so far). The
   5090 has 545 GB free. Proposed: HF for weights and label datasets now (policy already says
   so), and the owner's call on a second copy of the rest (the 5090, a second drive, or none).
5. **The background queue's home.** `marker_queue.py loop` runs as a `nohup` process on the
   Mac, so the 5090's idle-time work stops when the laptop sleeps. Proposed: move it to the host
   as a self-resubmitting Slurm job, or keep it local and accept that.
6. **Where the scheduler lives.** Proposed: vibes-repo `packages/scheduler`, because OCR, store
   builds and embeddings are jobs that are not models; rig-core consumes it. Alternative:
   rig-core, if jobs are only ever model jobs.
7. **Local budget numbers** (proposed in [environments.md](environments.md)): heavy means 2 GiB
   or more at peak; at most two heavy jobs; keep 6 GiB of memory and 15 GiB of disk free; nothing
   local runs above 75% of cores for more than a few minutes unless scheduled.

## Red

- The Mac's internal disk had **19 GiB free** at 4:33 PM, 4 GiB above the 15 GiB floor: the
  block store is 27 GB plus a 1.4 GB WAL, and `.local/work` holds 22 GB of staging.
- The archive is a **single copy** of most of the record, and the newest block-store backup on
  it is from 2026-11-06, before the keyed load.
- **Only best-blocks is on Hugging Face** (`heygrady/best-blocks-model`, model tag v5, dataset
  tag v3, verified round trip 2026-11-08; the draft said none, wrongly). page-skip,
  block-type-model, ad-mask-model and region-model have no HF repos, against the `model-package`
  skill (vibes-model: "one model repo and one dataset repo per model, a tag per version"). Off
  policy, not urgent, but it is the only off-site copy the policy provides.
- Two `gpu_host.py` copies (tecmo, football-scans) and tecmo's ledger moved from `GPU busy` to
  `heavy busy` lines while football-scans' `AGENTS.md` still names the old forms.
