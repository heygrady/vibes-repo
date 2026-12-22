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

## Tests (`tests/test_budget_host.py`)

A fake cache in a temp folder with free space passed in: each refusal, what goes first, what never goes,
a second download beside one under way, and the limits of each kind of host.
