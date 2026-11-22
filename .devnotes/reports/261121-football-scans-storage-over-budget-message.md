# repo-doctor storage: the over-budget message prints the size, not the overage

From football-scans, 2026-11-21. Red, small.

`packages/repo-doctor/src/storage/check.ts:195-199` emits
`${(size / 2 ** 30).toFixed(1)} GiB over its budget of ${b.budget}`. `size` is the folder's total.
So a 3.3 GiB cache with a 3 GiB budget reads "3.3 GiB over its budget of 3 GiB", and `.local/work` at 20.0 GiB
read "20.0 GiB over its budget of 20 GiB". Two upkeep workers misread the overage today.

Fix: print `size - limit` as the overage. Include the size too, e.g. "3.3 GiB, 0.3 GiB over its budget of 3 GiB".
Separately, `.local/cache/page-images` regrows during entry-split reviewer runs (packets render pages). The
page-images package may want a size cap or prune command.
