# Drive jobs

A job with a `drive` section reads its inputs from Google Drive and files its own results there,
on the machine that does the work. Once it is submitted the Mac can be off.

```json
"drive": {
  "reads": {"model": "card-join/models/loop-s06", "cards": "card-join/fill/${FILL}"},
  "writes": "card-join/scores",
  "run": "${RUN}"
}
```

| Field | Meaning |
| --- | --- |
| `reads` | name to folder. The script finds each at `$DRIVE_IN_<NAME>`, on local disk and read-only. A missing or empty one stops the job. In place of the folder, `{"from", "only", "later"}` fetches less, or later ([start fast](#start-fast)) |
| `writes` | the product. Results go to `<writes>/parts/<run>/` |
| `run` | the run's folder name (default: the job's name). One run, one folder, one writer |
| `as` | `part` (default), or `version`: `writes` is itself the whole new folder, such as a model |
| `brings` | small result files that also come home: paths or globs under `outputs_dir`, such as `["model/metrics.json", "model/*.jsonl"]`. One of 100 MB or more stays on Drive. More than 50 files or 200 MB in all: none comes home, and the command that fetches them is printed |
| `pack` | `true`: a part of many small files is filed as one archive ([below](#many-small-files)). Off by default |
| `mount_wait_s` | how long to wait for Colab's mount (default 3600) |

Paths are under the repo's Drive folder: `driveRoot` in `scheduler.json`, else `projects/<name>`.
The spec names no login. A Colab host uses its mount; any other host uses the rclone login its
`hosts.json` entry names (`"rclone_remote": "gdrive"`), and is refused without one; a rented pod gets the
owner's login for that rental ([runpod.md](runpod.md#what-the-owner-gives)). A login that does not start at My Drive also
needs [`drive_root`](scheduler.md#where-the-drive-login-starts-drive_root).

On a host that reaches Drive, a job without `drive` (and not a `queue` or `serve` job) warns on every
run: its results take the detour through the Mac. Add the section, or say why not in `drive_reason`.
A repo whose live jobs are converted sets `requireDrive` in `scheduler.json`, and the warning becomes
a refusal.

## Start fast

A machine that fetches 12 GB before a step that reads 1 GB is paid, or held, for nothing. Fetch what the
first step needs, and let the rest arrive while it works:

```json
"reads": {
  "pages":   "assets/pages/v3",
  "vectors": {"from": "assets/vectors/r7", "only": ["core/**", "index.json"]},
  "scans":   {"from": "assets/scans/v2", "later": true}
}
```

- **`only`** names the files to bring, as rclone globs under the folder: `*.json` is a name at any depth,
  `core/**` is everything under `core`. The script sees the same files whether the folder is packed or
  loose; a pack is downloaded whole and only the named files are kept. No match stops the job.
- **`later`** is fetched beside the script, in the order written, after it starts. Where a step needs one,
  `dir=$(drive_in scans)` (from `$JOB_LIB`) waits for it and prints its folder. Room for it is checked
  before the first step, like any input. If it does not come, `drive_in` says why and fails; a job that
  never asks is not harmed.
- **A smoke takes a slice**, not the whole input: `"modes": {"smoke": {"drive": {"reads": {...}}}}` with an
  `only` that names one shard. `reads` is replaced whole, so name every input.
- **The log says what the wait was**: `inputs ready after 96 s: the job's own work starts now`. Over 3
  minutes with several inputs, it says how to shorten it. An input of over 500 small files is named too.
- Files on Colab's mount are copied 32 at a time, since each costs about a second whatever its size.
  Few, large files are still much faster.

## Many small files

Drive creates 3-4 files a second, and the machine is held while they are filed: 3,600 files take 17
minutes. A part over 500 files says so when it is filed. `"pack": true` files a part that has at
least 200 files averaging under 4 MiB as one archive and its index, then the marker as usual, so
`$DRIVE_DONE` and resume work the same and the receipt counts the files inside (`packed`).

- The form is the [Drive cache's](../../store/docs/cache.md): `python -m vibes_store.cache fetch`
  opens it, and so does `reads` in a later job. A reader that lists loose files on Drive does not:
  that is why it is off by default.
- `reads` names the part or a folder above it, never a folder inside a packed part.
- The host needs a `zstd` program for its `tar`, or Python 3.14. When it has neither, or packing fails, the part is filed loose
  and the log says so. Packing needs free disk for about twice the part, for a moment.
- A part with a file whose name starts `_pack` or `_filing` is filed loose.
- A retried part removes what the earlier try left, so there is never a second pack or a pack
  beside loose files.

## Start from the template

```sh
vibes-scheduler new parts page-sizes --tier cpu --recipe card-join --reads pages/v3 --writes page-sizes
```

It writes one spec and one short script, and never overwrites. `parts` is many independent results;
`result` is one, such as a model, filed as its own version folder. A recipe the repo has is reused with
its setup script; a new name also writes a setup script. Then fill in the work, `uploads` and measured
numbers in `host` and `plan`.

Keep `${RUN}` in both the name and `drive.run`, as the template does. Each run then has its own folder on
the host and all share one trust record. With a fixed name, a new `RUN` finds the last run finished and
does nothing.

## What the job's script does

- Write each finished result as a folder under `outputs_dir`, with the marker (`page_marker`, else
  `done_marker`, else `DONE`) last. A marker holding a nonzero exit code is not a finished part.
- Or let `$JOB_LIB` do it, on bash 3.2 and later: `. "$JOB_LIB"`, then `drive_in NAME` (an input's folder, waiting for a
  `later` one), `part_done NAME` (already filed or finished?), `dir=$(part_open NAME)` for an empty folder, and `part_close NAME`, which writes the marker.
- To resume, skip the parts listed in `$DRIVE_DONE` (one path per line): this run already filed them.
- Nothing else. No copy commands, no paths on Drive.

## What the scheduler does on the machine

1. Fetches the inputs and checks they arrived whole. They land in `<root>/drive-cache`, shared by
   the host's runs and named by what Drive lists in the folder: a second run downloads nothing,
   and a changed input is a new copy. One unused for seven days is removed. **All the inputs are sized
   first**, and a job that would take too much stops before the first byte
   ([disk-budget.md](disk-budget.md)).
2. While the script runs, files each finished part within about a minute. The files go first and
   are compared (md5 through rclone, size on a mount), then the marker.
3. Every five minutes writes `status.json` in the run's folder: state, parts filed, last log lines.
4. At the end files the rest, then writes `RECEIPT.json`. **A run without a receipt is not
   finished.** Loose files at the top of `outputs_dir` go to `_run/`.

A job that succeeds but leaves files in no finished part fails, so nothing is lost quietly. A run
ended at its time bound still files what it finished. A run whose receipt exists does nothing: use a
new `run` name to do it again.

## Trials and the Mac

- A smoke or burn-in goes to `jobs/<job>/outputs/<time>/` with a one-day lease in `asset.json`,
  never into the product. The job's next trial removes the expired ones, and the nightly
  [fix on Drive](storage.md#fix-on-drive) moves any expired scratch to the trash 3 days past its
  lease. A trial's model weights are deleted on the host first (`keep_trial_weights` keeps them).
- `run` and `pull` bring home telemetry, the logs, the receipt and what `brings` names, over one
  connection, each file checked by sha256. Weights stay on Drive. A job that exits 0 with no receipt is reported as failed.
- `clean` and `clean --older-than` count a receipt as proof that the run folder can go.

## Containers, plans and assets

- In a container job only the job's own step runs inside. Fetching and filing happen around it, on
  the host, so an image needs no rclone and no login.
- `plan_command` runs before the inputs are fetched (outside a container), so it cannot read them.
  A plan with nothing to run succeeds without a receipt.
- Use `reads` for a folder on Drive. Use `assets` for a registered version pinned by its manifest;
  a host that lacks one fetches it from Drive before the run ([assets.md](assets.md)).

Not supported: `queue` and `serve` jobs. They are refused, not half done.
