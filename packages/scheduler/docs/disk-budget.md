# What a job may download (`budget_host.py`)

A job once could ask for any folder on Drive and get it, 200 GB included. Now the machine adds up every
input it does not hold yet and decides before a byte moves. A refusal names the size, the largest input
and the ways out. Nothing is downloaded, and nothing is removed to make room for a job that does not fit.

## Limits, per host (`hosts.json`, in GiB)

| Field | Meaning | `local` (this Mac) | Slurm host | Colab, rented ssh |
| --- | --- | --- | --- | --- |
| `max_fetch_gib` | what one job may download without naming its size | 2 | 50 | none |
| `cache_budget_gib` | what the Drive input cache may hold | 10 | 150 | none |
| `min_free_gib` | what stays free on the disk | 15 | 10 | 10 |

A field in the host's entry wins; `0` means none (for the first two). Machines that are thrown away have
only the floor: their disk goes with them.

## Taking more on purpose

`"drive": {"fetch_gib": 120}` says the job is meant to download up to 120 GiB. It replaces the host's
`max_fetch_gib` for that job, in both directions: a job that grew past the size it names stops too. The
budget and the floor still hold.

## Making room

Over the budget or under the floor, the least recently used inputs go first, only as many as needed. An
input stays while a run that has not ended reads it (its `status.json` is neither `done` nor `failed`), or
while its download is under way. An ended run's link to a removed input goes with it.

## One cache per machine

Repos that share a machine name one folder, `"drive_cache": "/home/me/gpu-jobs/drive-cache"`, in each
one's entry: an input is held once, and one budget covers it. Give them the same `cache_budget_gib`.

## Assets

`assets fetch` holds to the free floor. Registered versions are deliberate and are pruned by
`assets prune`, so the input budget does not count them.

## Not covered yet

Hugging Face downloads and copies a job's own script makes. Plan:
`.devnotes/projects/10-local-copies/README.md`.

## Host budgets

The limits above bound what a job downloads. These bound what stays on a host (`quota.py`). All are
opt-in per `hosts.json` entry, in GiB:

| Field | Bounds |
| --- | --- |
| `budget_gib` | this repo's `root` (another repo's folder inside it, marked `external:`, is not counted) |
| `host_budget_gib` | everything under `host_root` |
| `host_root` | that folder, when it is wider than `root` (also where links are looked for) |

Suggested for the 5090 (ADR 0006): `"host_root": "/home/<user>/gpu-jobs"`,
`"host_budget_gib": 400`, and a `budget_gib` per repo.

- **Over budget, evict first.** After a job (at most once an hour per host), and before a full run: practice runs and filed
  runs ([retention](storage.md#retention-clean---older-than)), then expired scratch and caches over
  their own budget, then the least recently written parts of this repo's caches (a `cache` record
  with a `rebuild`), only as many as needed and only while no job is queued or running there.
- **Still over, warn, then refuse.** For 3 days from the first time a host is seen over budget,
  full runs go and `run` warns with the date; from then it refuses a new full run for this repo on
  this host and names the five biggest folders. Smokes and burn-ins still run. The first time is
  kept in `<state>/over-budget.json` and forgotten once the host is under again.
- [Held runs](storage.md#holds) are not evicted.
- **Never** evicted or offered for deletion: a folder whose record says `this` (the only copy). It
  is listed as such: file it on Drive first.
- `soft_budget_gib` is the older warning-only line in `status`.

Tests: `tests/test_quota.py`.

## Tests (`tests/test_budget_host.py`)

A fake cache in a temp folder with free space passed in: each refusal, what goes first, what never goes,
a second download beside one under way, and the limits of each kind of host.
