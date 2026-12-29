---
name: google-drive
description: Working with Google Drive from the Mac, Colab, the 5090 and rented GPUs - Drive as the home of large data products and job outputs, which identity each machine uses (one owner login per machine through rclone, Colab's own mount approved in a Rex pane, and the older split logins being retired) and what each can see and write, the folder layout, jobs that read inputs from and write outputs to Drive without relaying through the Mac, checking copies, and the errors people hit (403 storageQuotaExceeded, two files with one name, files that seem missing, a mount that fails without a terminal, dropped Colab sessions). Use when a job or script reads or writes Drive, choosing where a job's output or a data product lives, setting up Drive on a new machine, an rclone or Drive API or drivemount error, sharing a Drive folder, or moving data off the local disk or the USB archive.
---

# Google Drive

Drive is the home of our large data products and job outputs. The Mac's disk is small and the USB
archive is slow and on one machine; Drive has the room and every runner reaches it. The owner:

- 2026-12-20: "make it easier to manage durable job storage on the drive directly from the job
  rather than relaying to the mac all the time."
- 2026-12-21: "We should be working directly with google drive", and of the USB drive: "I would
  use the usb drive for less and less."

- 2026-12-21: "We want jobs to have a two-way relationship with the drive and not use the mac as a
  go between ... for work to naturally go to the right spot as part of the job, managed within the
  job."

So: **the job itself reads its inputs from Drive and puts its outputs in their final place on
Drive.** No step on the Mac fetches, merges, publishes or files anything afterward. The Mac may
start a job and look at results; a job that has started finishes with the Mac asleep. New products
get a Drive home, not an archive one.

- **Who can see and write what, and why:** [references/permissions.md](references/permissions.md).
  Read it before setting up a machine, sharing a folder, or trusting a listing.
- **Writing a job that uses Drive:** [references/jobs.md](references/jobs.md).
- **An error or a surprise:** [references/troubleshooting.md](references/troubleshooting.md).
- **Formats, manifests, versions:** [vibes-store](../vibes-store/SKILL.md). **Leases and
  `asset.json`:** [disk-upkeep](../disk-upkeep/SKILL.md).

## Pick the route by machine

| Machine | Read | Write | Never |
| --- | --- | --- | --- |
| **Mac** | rclone `gdrive:` (the owner's login) | rclone `gdrive:` | |
| **Colab** | Colab's mount, or the service-account key when the job only reads | Colab's mount | rclone; the owner's token |
| **5090** | rclone `gdrive:` (its own owner login) | the same `gdrive:` | the Mac's config |
| **Rented pod** | its own owner login, approved for that rental and revoked after | the same | the Mac's or the 5090's config |

The Mac's `gdrive:` is rooted at `example-ml`'s folder; the 5090's is rooted at My Drive, so a repo
there is `gdrive:projects/<repo>`. New jobs use these logins, not the service-account key or
`gdrive-pod`, which stay only until the jobs using them move. Add a machine with
[scripts/add-machine.sh](scripts/add-machine.sh).

In Python, use `vibes_store.drive` (one API over the mount and rclone) and
`vibes_store.drive_sa.ServiceAccountReader` (the key) rather than new rclone calls. In a job
script on the mount, plain file operations are fine.

## The four things that surprise people

1. **Access depends on the identity, not the folder.** The same path lists differently for each
   login. A `drive.file` token leaves out files it may not see **without an error**: on 2026-12-21
   a folder of 1,528 files listed as 1,275 for it. An empty or short listing is not proof that a
   file is missing.
2. **Drive allows two files with the same name in one folder.** "Create if it isn't there" by a
   writer that cannot see the existing file makes a second one. This hit 112 files on 2026-12-20,
   and a mirror then copied the smaller files over the full ones.
3. **A service account cannot create files in My Drive.** It has no storage, and whoever creates
   a file owns it: 403 `storageQuotaExceeded`, even with terabytes free. Sharing the folder with
   it as Editor does not help. It can read, and overwrite a file the owner made.
4. **The Colab mount needs a person once per session.** That is expected, not a problem to
   engineer around (owner, 2026-12-21: "it's just how it works. It's easy and there's no need to
   fight it"). Open it in a Rex pane:

   ```sh
   rex split --split=below -- zsh -c 'colab drivemount -s <session>; echo "exit code $?"; read'
   ```

   Then wait on `rex capture -b <block>` until it shows `exit code`. It needs a real terminal, so
   it fails in an agent's own shell.

## Rules

- **One writer per folder, and no merge step.** Each run writes its own folder. A product that grows
  run by run is a set of run folders that readers read together ([jobs](references/jobs.md)), so
  nothing has to be merged by a machine that sees everything.
- **The receipt goes last.** Write the data, then `DONE` or the manifest. A reader trusts a
  folder only when the receipt is there.
- **Check by md5 before deleting the other copy**, from an identity that sees everything:
  `rclone check <local> gdrive:<path> --one-way`. Same name and size is a hint, not a check.
- **Pack by default, few large files (Drive / GCS / S3 / Dropbox).** Small-file storms hurt every
  cloud object store (Drive creates only ~2–3 files/s; GCS/S3/Dropbox add listing latency and
  per-request cost; Colab's mount fails on very large folders). Pack into Parquet or WebDataset tar
  shards of 100 MB to 1 GB, and set **`"drive": {"pack": true}`** on every multi-file job output
  (loose files are only for `<200` files or mean size `>=4 MiB`, or an explicit `pack: false` with
  `pack_reason`). Thresholds for both **reads and writes**: `>500` loose files = **WARN**,
  `>5,000` loose files = **REFUSE** unless packed (or `--allow-loose`).
- **Avoid bloated or repeated fetches.** Check upstream content fingerprints in manifests instead
  of downloading unused directories; collapse overlapping input bundles into one packed bundle per
  run; gate host caches on `.whole` matching the remote `_pack.json` md5; never leave intermediate
  shards or uncompressed copies beside compressed outputs inside `$OUT`.
- **Copy to local disk, then work.** No SQLite, virtual environment or random reads on a mount.
- **Copy, don't sync.** `rclone sync` deletes at the destination. Use `rclone copy`.
- **Credentials stay put.** Each machine has its own login; none is copied to another machine. Placing any
  credential on a new machine needs the owner's yes, naming the credential and the machine.

## Layout

`My Drive/projects/<repo>/`, the same on every machine:

```text
projects/<repo>/
  <product>/<version>/    products and models: versions never change once written
  jobs/<runner>/...       queues, leases, and outputs/<run>/ with a receipt
  cache/                  rebuildable; has a budget
```

- Existing top-level names stay; new job outputs go under `jobs/`. (Provisional: it follows
  `example-ml`'s Drive record proposal of 2026-12-20.)
- Every asset folder has an `asset.json`: `keep` for a product, `scratch` with a lease for a run.
- Each product has one entry in the repo's `storage/homes.json`, resolved with
  `vibes_store.homes`. Drive is the `record`.
- On the Mac, a remote may be rooted by folder id, so `gdrive:` can already mean
  `projects/<repo>`. In `example-ml` it does; writing `gdrive:example-ml/...` there makes a
  nested duplicate. My Drive's root is `gdrive,root_folder_id=root:`.

## Upkeep

Drive has no budget per folder: My Drive is one pool, and a folder per project is the normal way to use it
(shared drives are for work and school accounts). So the budget is ours to keep: 1 TiB per repo is a
question, not a wall ([ADR 0006](../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md)).

- **Weekly**, `vibes-scheduler storage --gdrive`: size against the budget, trash, two files or folders with
  one name, job outputs past their lease, versions beyond current and previous.
- **New results get a new path.** Overwriting in place leaves old versions behind that also use space.
- **Trash** counts for 30 days, then goes by itself. `rclone cleanup` empties the whole account's trash,
  not one project's: the owner's call.
- **Not used:** Drive for desktop. macOS decides how big its cache grows, so it can fill the disk we are
  protecting. To browse, use the web page.
- **rclone settings that suit Drive:** `--transfers 4 --checkers 8 --drive-chunk-size 64M
  --drive-stop-on-upload-limit`, and `--fast-list` to list or check a whole tree.

## Moving something off the Mac or the USB drive

1. Find every reader first, by content: code joins paths from pieces, so a search for the written-out path misses
   some ([archiving](../disk-upkeep/references/archiving.md), step 1). Read the lists that name data too, in this
   repo and in the repos that read it: `external-assets.json`, `assets.json`, job specs, model registries. What code
   or a registry's current version still opens moves, whatever its age. "Already on Drive" needs a matching md5: two
   models of one design have the same names and sizes.
2. Pack loose small files ([vibes-store](../vibes-store/SKILL.md)).
3. `rclone copy <local> gdrive:<path>`, then `rclone check <local> gdrive:<path> --one-way`.
4. Write `asset.json`, and point `storage/homes.json` at Drive.
5. Repoint and run the readers. A Mac reader copies what it needs into a leased cache under
   `.local/cache/`.
6. Then the old copy can go, by the rules of its tier: `local-upkeep`, or `archive-upkeep` for
   the USB drive (a sole copy is never deleted).
