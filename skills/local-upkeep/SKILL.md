---
name: local-upkeep
description: The local folder ceremony - what may sit under .local/ and for how long: checkouts of hot datasets with a lease and a budget, caches with a rebuild, scratch with an expiry, keep only for the sole copy; the .local/AGENTS.md that declares each folder's retention; tagging an untagged folder (a low-low agent's procedure), the doctor decision per asset (a mid-low agent's procedure), expiring leases, and a sync host as a destination. Use when making a work folder or checking out a dataset, at the end of a job that made scratch, when the storage doctor flags something under .local, when disk is low, or when asked to "tag", "check out", "lease" or "expire" a local asset.
---

# Local upkeep

The owner's policy (2026-11-08, in `disk-upkeep/references/asset-record.md`): local holds what
belongs on GitHub, code deps and machine caches, and **hot datasets only while a job runs here**,
checked out with a retention policy and within budget. A sync host, where the repo has one
(opt-in, a `worker` environment in `vibes.json`; e.g. the owner's 5090), is a destination, not a
record: it pulls from GitHub and HF and runs the jobs. Working from the archive is slow, so a copy
local is sometimes required; that copy is a checkout.

Read `disk-upkeep` first for the designations, the floor and the never-touched list; the record
format (`asset.json`), the lease and the tagging and doctor procedures are in its
[asset-record reference](../disk-upkeep/references/asset-record.md). This skill is what is
specific to `.local/`. What a dataset is, its format and how it is read or written:
[vibes-store](../vibes-store/SKILL.md).

**Everything here is a cache with a budget** ([ADR 0006](../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md)):
losing `.local/` should cost time, never data. Three things follow:

- **`keep` belongs on Drive.** A `keep` here is a sole copy waiting to be filed. The one exception is a
  working database, which stays with a snapshot on Drive.
- **Being named in code does not make a folder permanent.** After its lease, the nightly pass files it on
  Drive and removes it, and the reader fetches it back by the same path. A repo gets this once its
  `storage/homes.json` has a `cache` section; until then the pass lists such folders with their sizes.
- **Trial runs and weights do not come here.** A job files its results on Drive itself
  ([jobs](../google-drive/references/jobs.md)).

**Before you make a folder here**, look its kind up in the
[machine contract](../disk-upkeep/references/contract.md): most kinds do not belong on the Mac at all.

## The ceremony

1. **Check out** (a hot dataset for a job): copy it from its record (HF, the archive, or a sync
   host), verify the copy (file count and size, or hash), and write `asset.json` in the same
   step: `designation: checkout`, `record`, `verified`, `purpose`, and a `lease` with who, why and
   an expiry date or the ticket that closes it. Check the repo's budget for `.local/` first
   (`docs/storage.md`); over budget, expire something first.
2. **Make a cache or scratch folder**: `asset.json` with `rebuild` (cache) or a `lease`
   (scratch). Date scratch using the [scratch lease policy](../disk-upkeep/references/asset-record.md#scratch-leases).
   A tool's own cache dir that code reads whole gets a table row.
3. **Use it.** Local agent queries (reading a store to answer a question) are common and fine;
   a long job should run on a sync host where the repo has one.
4. **Extend or expire.** A renewal edits `until` and records the reason in that day's log.
   At the end of a job, delete your own scratch and expire your checkouts (set `until` to today).
   For expired folders other sessions left, save them to Drive before deleting:
   `repo-doctor storage --expire --save-to <rclone path>`
   ([asset record](../disk-upkeep/references/asset-record.md#scratch-leases)).
   For candidate scratch, do the cleanup when the candidate is promoted or dropped.
5. **Expire.** A checkout with a verified record and an ended lease is deleted, no questions.
   Verify the record still exists first (one `ls`/`hf` call), delete, log the logical bytes freed.
   An ended lease on a `this` record is **not** deleted: it is flagged for the owner.
   Nor is a folder a model registry references, by hand either: move the files and repoint first.
6. **Run the doctor** (`yarn repo-doctor storage`) at the end of any job that touched `.local/`.
   It does not see the session scratchpad: check and clean that too
   ([agents' temp files](../disk-upkeep/references/agent-temp.md)).

The repo keeps `.local/AGENTS.md` (generated from the tracked `docs/storage.md`; the table is the
source of truth because `.local/` is gitignored): one line per folder with its designation,
retention and budget, pointing at the table and this skill. Regenerate it when the table changes.

## What goes where in `.local/`

| Kind | Designation | Notes |
| --- | --- | --- |
| Hot dataset for a running job | `checkout` | lease, verified record, budget |
| The live store with local writers | `keep`, record `this` or its snapshot | a sole copy until a snapshot is verified; flagged, never deleted |
| Model and package caches, tool caches | `cache` | rebuild command; machine caches (HF, uv) are keep-and-ignore (`disk-upkeep`) |
| Job output, drafts, dumps | `scratch` | lease; never cited as a source |
| Code and docs | not here | GitHub |
| A file loose at the `.local/` root | a violation | tag it or move it into a family |

## Tagging (low-low agent, one asset)

Follow the tagging procedure in the reference (its step 3 maps a catalogue's tiers). Work
folders (`.local/work/<slug>/`) take their own `asset.json`; the folders in the table (`store/`,
`cache/<tool>/`) take a table row. Never open `*.sqlite`.

## Doctor (mid-low agent, one asset)

Take the next tagged asset and decide, per the reference table:

- **delete** when it is scratch past its lease, a cache with `free`/`minutes` rebuild that is
  not needed, or a checkout with verified record and ended lease. Verify the record first.
- **migrate** when it is `keep`/`this` and valuable: copy to the archive, verify, record
  `archive:<path>`, then it becomes a `checkout` whose lease the owner sets (or it is deleted
  if nothing reads it locally). Hand the archive side to `archive-upkeep`.
- **publish** when it is a model or label dataset: `archive-upkeep` Publish, then record `hf:`.
- **move** when it is in the wrong place: into the family folder the table names; then tag it.
- **ask** when the policy does not decide: one line on the owning track's Now, next asset.

A huge hot file (a live store) is migrated or snapshotted before anything else touches it, and
the doctor never opens a database to look inside.
