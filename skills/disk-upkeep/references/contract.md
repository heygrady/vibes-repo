# What each kind of data gets on this Mac

The default contract between our code and the machine it runs on. Look up what you are about to make,
do what its row says, and you never have to think about the disk again.

> - hosts run jobs
> - repositories store assets
> - the local edits and orchestrates
>
> (owner, 2026-12-26)

**Three places.** Google Drive holds every dataset, model, label set and result (`projects/<repo>/`). A
job host (the 5090, Colab, a rented pod) does the heavy work and talks to Drive itself. The Mac holds
code, what you are working on this week, and a small cache of Drive.

**The numbers.** 10 GiB for a whole project folder, everything in it counted. 15 GiB always free on the
Mac. More than 10 GiB for any one purpose is a decision the owner makes, not something that happens.

## The table

| You are about to make | Do this | What stays on the Mac |
| --- | --- | --- |
| **A dataset or database others read** | Build it under `.local/work/<slug>/`, publish it to Drive as a new version, read it by its `.archive/` path. Parquet; the tool per job: [vibes-store](../../vibes-store/SKILL.md) | The current version, while it is read. The one before it is on Drive, not beside it |
| **A new version of a big product** | One staging copy, then publish and drop the staging in the same step. Rewrite only the parts that changed. No `before/`, `next/`, `-prev` or `-old` copies: Drive has the last version | Nothing extra |
| **A study, an experiment, scratch** | `.local/work/<slug>/` with an `asset.json` lease ([record](asset-record.md)). Code someone will run again goes in a package; a finding goes in the ticket | Until the lease ends, then it is saved to Drive |
| **Labels, reviews, notes for a model** | A label rig on rig-core, from the first answer (`example-models`' `label-rig` and `model-package` skills; `pkg-doctor new py-model-package`). Its ledger, packets and round files are already solved. Never your own JSONL folder, SQLite file or JSON per answer | The live ledger. Closed rounds are one Parquet each, on Drive |
| **Pictures: scans, crops, thumbnails** | Render when needed through the repo's picture package (`page-image` in `example-ml`) and its capped cache. To keep them: tar shards ([small files](../../vibes-store/SKILL.md#never-a-file-per-item)) | The cache, under its cap |
| **One file per page, reply, key or item** | Don't, not even in a trial. [The forms that work](../../vibes-store/SKILL.md#never-a-file-per-item) | |
| **Data collected from the web or an API** | A SQLite inbox while it runs, packed into Parquet, filed on Drive | The inbox, until it is packed |
| **Job inputs** | The job reads Drive on its own machine, and only what its first step needs; the rest comes `later` (vibes-repo `packages/scheduler/docs/drive-jobs.md`, Start fast) | Nothing |
| **Job results, checkpoints, weights** | The job files them on Drive. `brings` names the few small files to look at | The receipt, the log and `brings` |
| **A smoke or burn-in** | A small slice. Its outputs have a one-day lease on Drive, its weights are deleted where it ran | The receipt |
| **A public model** | The shared cache (`~/.cache/huggingface`), once for the machine. Never a repo's own copy | One copy, while some repo names it |
| **A Python environment** | `uv sync` with uv's own defaults: files are shared with its cache, so an environment costs about 0.1 GiB, not the 2 GiB it lists. Never `UV_LINK_MODE=copy`, or a uv cache inside a repo (`cache-dir`, `UV_CACHE_DIR`, a host's `uv_cache_dir`): `repo-doctor storage` names the setting (`storage-second-uv-cache`). Python stays on a version our packages have prebuilt files for: `repo-doctor check` warns (`python-source-build`) | The environment |
| **`node_modules`** | One per checkout, about 0.8 GiB, not shared. Yarn's own cache is the machine's (`~/.yarn/berry`): no `enableGlobalCache: false`, which keeps every package a second time in the repo (`storage-private-yarn-cache`) | One, in the main tree |
| **A second checkout or worktree** | Rarely: the hot branch is shared. If you need one, put it in your scratchpad, push its branch the day you commit to it, and delete it when the task ends. It costs `node_modules` and whatever it builds, and work left in it is invisible to everyone else | Nothing |
| **Logs** | A job's go with its results. A local tool's go to `~/Library/Logs` or `.local/logs/`, and the tool keeps the last few | A few MB |
| **Temp files** | The session's scratchpad, or `$TMPDIR` in a `with` block. Tests: `tmp_path` ([agents' temp](agent-temp.md)) | Nothing after you finish |
| **Game ROMs** | The NAS (`shared:~/projects/<repo>/`). Never Drive, git or a public place. The nightly pass takes a work folder that holds one to the NAS, when the repo's `storage:expire` names it (`--save-roms-to`) | The one or two you are testing with |
| **Old code nobody runs** | The repo's private `-parked` repo on GitHub, with a row saying what it was and where its data is | Nothing |

## Time Machine

Time Machine keeps what cannot be made again: code not yet pushed, a `keep`, the working stores. What
can be made again stays out, from the day it is made, and the tools do it: every commit marks new
`node_modules`, `.venv` and tool caches, and every night all projects and the shared caches are checked
(`yarn repo-doctor machine --backup-scope` lists what is still backed up; `--apply` marks it).

- **Your part is the designation.** A `.local/` folder with a `cache`, `checkout` or `scratch` row or
  record is out; anything undesignated is backed up. A `keep` that must not leave this Mac (a signed-in
  browser profile) says so: `Backup` = `no` in the table, or `"backup": false` in `asset.json`.
- **It still costs disk to write and delete.** Before each backup macOS takes a snapshot of the whole
  volume, excluded folders too, and keeps it for up to a day. A 40 GB job output written and deleted
  within the hour can hold 40 GB until tomorrow. When the disk then runs short, macOS drops the
  snapshots and the backup that was running fails (2026-12-26). So large things that come and go belong
  on a job host, not here.

## Before a step that writes more than 1 GiB here

1. **Can it run where the data is?** A host next to Drive does it without the Mac.
2. **Which part do you need?** One source, one season, one shard, the columns you read. Not the corpus.
3. **What goes when it ends?** Write the lease now; the step that makes the next version removes the last.
4. **Will it do it again?** A producer that adds a folder each run needs a limit in its code (`keep 1`), not
   a clean-up later.

## Picking up old work

The next session does not need the old one's 100 GB. Fetch what the first command reads and let the errors
name the rest: opening a missing `.archive/` path prints the command that brings it. A step that reads
several asks for them together first (`vibes_store.cache.missing_of(paths)`): one stop with one command, not
one stop per input. What you never fetch is worth more than what you clean up (Time Machine, above).

```sh
uv run python -m vibes_store.cache missing          # what Drive has and this Mac does not
uv run python -m vibes_store.cache fetch .archive/<path> ...   # the parts you read, not the folder above
uv run python -m vibes_store.cache evict .archive/<path> ...   # done with it: Drive keeps it
```

A job needs nothing here at all: its spec names its inputs on Drive. The `job-dust-off` skill is the rest.

## What tells you

You don't have to remember any of this. Each of these states a fact and names the fix; one that is wrong is a
bug to report, not to work around.

| When | What says so |
| --- | --- |
| At a commit | `disk: this project held 34 GiB of its 10 GiB ... Grew since ...`, once a day, from the last measurement; and the free-space floor |
| `yarn check` | `python-source-build`: a package that would be compiled at every install |
| `yarn repo-doctor storage` | no record, no end date, over budget, more than 500 small files in a folder |
| `vibes-scheduler doctor` and `run` | no `drive` section, a smoke that is the whole job, loose inputs, a slow start, a download over the limit |
| Every night, 04:30 | Ended leases and the longest-unused folders of a project over its size go to Drive, checked first. The log: `~/Library/Logs/vibes-storage-expire.log` |

A project declares its size and what may leave in `docs/storage.md`
(repo-doctor `docs/storage.md`, "A project over its size"). **A folder you only read** looks unused to the
nightly pass, because macOS notes only the first read after a write: give it a `stays until` row while you
need it. Nothing is lost either way, it is on Drive.
