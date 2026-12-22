# 10: local copies are a managed cache

Track: [standards](../../tracks/standards.md). Status: **steps 1 and 2 approved and built 2026-12-21**
([disk-budget.md](../../../packages/scheduler/docs/disk-budget.md)); 3 to 6 proposed. Extends
[ADR 0005](../../../docs/decisions/0005-storage-lifecycle-and-friendly-tools.md), the `vibes-store`
library and `vibes-scheduler`. No new package. Builds on [09: portable jobs](../09-portable-jobs/README.md).

## What the owner asked (2026-12-21)

> It's all too easy to kick off a job and have it automagically download 200gb of data. We want to prevent
> those kinds of surprises.

> broadly we want stale-while-revalidate for any files we sync and we want to generally prefer stale
> forever but the idea of managing the local version of an asset as if it were cached and we were able to
> manage the budget.

Also: filling a local disk from Drive must be "intentional and respectful"; read direct or cache by what is
faster for the task; be liberal on throwaway hosts; on the 5090, "establish the contract for how long we
expect that asset to live"; on the Mac, "be clear about the disk cost associated with jobs and datasets";
choose file types that copy well between environments.

## The rule

The central store holds the record. **Any copy on a host is a cache entry: it has a source, a version, a
size, a last use, and a lifetime, and it counts against that host's budget.** Nothing large arrives without
its size having been checked first.

## What exists, and what does not (read in the code, 2026-12-21)

| Need | Today | Gap |
| --- | --- | --- |
| Know the size before a download | `drive_host.fetch` lists every input with its size | **It never adds them up.** No limit, no free-space check after listing |
| A cache budget | `drive-cache` declares `budget_gib: 80` | A run never enforces it. A run evicts by age only (7 days). `storage --fix` can prune, by hand |
| A free-space floor | `min_free_gib`, checked before launch | tecmo's 5090 entry sets 150; football-scans' entry for the same machine sets none |
| Job disk need | `plan.disk_gib`, checked before launch | A person's estimate; never compared with the real input size |
| One cache per machine | One per host root | The 5090 has two roots (tecmo, football-scans), so inputs can be held twice and the budget is per root |
| Hugging Face weights | `snapshot_download` in rig-core and about ten other files | No size check, no shared budget |
| Where a product lives | `storage/homes.json`, `vibes_store.homes` | football-scans has one; tecmo has none |
| Direct or cached reads | Inputs are always copied | No way for a job to say "read in place" |

A text search finds about 130 download lines in four repos (80 football-scans, 44 tecmo, 5 vibes-model, 3
stock-vibes). Most are in job scripts, and many of those are finished one-off jobs.

## Hosts

| Kind | Examples | Lifetime of a copy | Stance |
| --- | --- | --- | --- |
| **Throwaway** | Colab, RunPod, later Vast.ai, AWS, Google Cloud | dies with the host | Liberal: cache or read direct, whichever finishes sooner. Only check that it fits |
| **Durable worker** | the 5090 | a lease per asset, default 7 days after last use; `keep` for a named hot asset | One budget for the machine, least recently used goes first |
| **Workstation** | the Mac | short; 3 days after last use | Small budget. A large fetch needs a stated reason. Prefer the 5090 or an L4 |

## Freshness: stale by default

- **A pinned version never changes, so its copy is good forever.** No check, no network.
- **`current`** serves the local copy at once, then checks the store's small pointer or manifest and says
  "v13 is out, you are on v12". It does not download v13. A new job, or an explicit refresh, does.
- One running job sees one version from start to end.

## Direct or cached

A read states its use; the tool applies the host's stance.

| Use | Choice |
| --- | --- |
| One pass, or a few columns or rows | read direct |
| Many passes, random access, training | cache |
| Larger than the budget | stream shards, or refuse |

Direct reads need files built for it: Parquet for tables (DuckDB reads only the columns asked for) and
WebDataset `.tar` shards for images. DuckDB reads Hugging Face and R2 directly. **Drive has no such route
for DuckDB today**: Colab has its mount; elsewhere it would be `rclone mount` or `rclone serve`, to be
measured before we rely on it.

## Files that travel

The rules exist (`vibes-store`: Parquet, 100 MB to 1 GB files, WebDataset for images, no loose small
files). What is missing is a nudge at the moment of copying. Many small files are the real cost on Drive:
about 2 new files a second, so 10,000 files take over an hour. A fetch or a filing of over 1,000 files
averaging under 1 MB should print one line naming the packing helper.

## Work, in order

1. **No surprise downloads** (small, first). In `drive_host.fetch`: add up what is not yet cached, print it,
   and refuse when it would cross the floor, exceed the budget after eviction, or exceed the job's
   `plan.disk_gib`. The message gives the size, the largest inputs, and the ways out. `run` shows the same
   figure before launch when Drive can be listed.
2. **Budgets that hold.** Evict least recently used to stay in budget, never an input a live run links to.
   One cache per machine. Set the floor and budget for each host in both repos.
3. **One fetch for everything**, in `vibes_store`: `open(name, use=...)` resolves the product through
   `homes.json`, applies the host's stance, records the entry, and covers Drive, Hugging Face, R2 and GitHub
   releases. rig-core's Hugging Face code uses it. Live callers move when next changed.
4. **The Mac says its cost.** `where` and `run` print the disk a job needs here beside the 5090 and L4; over
   the Mac's per-fetch limit the job must name why it runs here.
5. **Scratch that cleans itself on the 5090.** Slurm has a plugin that gives each job a private temp folder
   and removes it at the end (`job_container/tmpfs`). To check: whether our Slurm under WSL supports it. If
   not, the scheduler already owns the run folder and can clear `$SCRATCH` when the job ends.
6. **One view**: `vibes-scheduler storage` lists each host's cache with size, last use, lease and budget.

Step 2 touches code that the agent-CLI clean-up is changing today (`drive_host.py` eviction, `clean`), so
this starts after that lands.

## Starting numbers

| Host | Free floor | Cache budget | Largest fetch without a stated reason |
| --- | --- | --- | --- |
| Mac | 15 GiB (existing) | 10 GiB (owner, 2026-12-21; was proposed at 20) | 2 GiB |
| 5090 | 150 GiB (existing, tecmo) | 150 GiB for the machine | 50 GiB |
| Colab, RunPod | 10 GiB | none | whatever fits |

On 2026-12-21 the 5090 had 221 GiB free of 1007 and the Mac 25 of 460.

## Not doing

- No sync daemon and no two-way sync: a copy flows down, results are filed up as new versions.
- No sweep over finished one-off jobs; they are deleted or left (project 09).
- Neon stays app data and Cloudflare stays the R2 bucket; neither becomes a file cache.

## Log

- 2026-12-21: owner approved steps 1 and 2 with the numbers above, the Mac's cache at 10 GiB. Built in
  `budget_host.py`. The limits are defaults by kind of host, so no `hosts.json` has to change to be
  protected. Left for the pin move in each repo: football-scans' 5090 entry gets `min_free_gib: 150` and
  both name one `drive_cache`. The job's `plan.disk_gib` is not compared: it covers outputs too.
