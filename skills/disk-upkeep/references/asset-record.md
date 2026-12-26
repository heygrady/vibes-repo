# The asset record, tagging and the storage doctor

The owner's storage policy, 2026-11-08, in the owner's words (football-scans first):

> "Let's add an AGENTS.md in local that explains the retention policy for each folder and a
> skill for the local folder ceremony. And same for archive policy and skills. This way we're
> enforcing this policy and declaring it."
>
> "Anything that is in the wrong place or lacking the proper metadata or format it is flagged
> and fixed by a low-low agent that uses the appropriate skill to tag it properly. Then we can
> decide how to handle this properly onboarded asset. This might mean moving it to the
> 'correct' spot local and then migrating to archive or publishing to hf or deleting according
> to policy."
>
> "We need a checkout policy and a lease policy so we know it's fair to just nuke stuff because
> the policy is clear and that asset is tracked. Getting things on hf helps. Working from
> archive is really slow and copy local is required for some things. And local agent queries are
> a common task."
>
> "feel free to clean up [archive]. We lacked clear policy previously."

## The tiers

Every volume organizes by `projects/<repo>/` and carries the **same** `asset.json`, lease, and
budget contract. Disk resources are managed with the same discipline as compute—including large
cloud volumes and remote GPU scratch, so nothing grows unbounded without an owner.

**One home, and caches of it** ([ADR 0006](../../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md)): Google Drive holds the record of everything that is
not in git or on Hugging Face. The other volumes are caches with a budget, and `keep` is only valid on Drive.
The archive and tailscale volumes stay in the table for repos that have not moved yet.

| Tier / Volume | Path contract | Holds | Skill |
| --- | --- | --- | --- |
| **local volume** | `~/projects/<repo>/.local/<asset>` | hot working state: code deps, machine caches, SQLite working stores, short-leased scratch, and hot datasets only while a job runs locally | `local-upkeep` |
| **archive volume** | `~/projects/<repo>/.archive/<asset>` | after the switch, a budgeted cache of the repo's Drive folder at the same paths; before it, the USB cold archive, retiring | `archive-upkeep` |
| **tailscale-volume** | `tailscale-volume/projects/<repo>/<asset>` | network-shared archive over Tailscale (SMB/SFTP), visible to both local and `tailscale-gpu` hosts; same contract as archive | `archive-upkeep` |
| **tailscale-gpu-volume** | `tailscale-gpu-volume/projects/<repo>/<asset>` | `tailscale-gpu` (SSH+GPU worker) local NVMe scratch, caches, and active runs; never a sole copy, same `asset.json` contract | `local-upkeep` (`sync` / `scratch`) |
| **google-drive** | `google-drive/projects/<repo>/<asset>` | **the record**, reachable from every runner (Colab natively, `tailscale-gpu`/RunPod/Vast.ai via `rclone`); 1 TiB per repo is a question, checked weekly | `google-drive`, `archive-upkeep` |
| **GitHub** | repos, TS packages, CI | source code, locks, releases | `publish`, `work-loop` |
| **Hugging Face** | private repos, revisions | official home of models and label datasets; vector products stay on archive/NAS | `archive-upkeep` |

`gdrive:<path>` records name an rclone path on the repo's Google Drive remote, e.g.
`gdrive:media-guides`, the `google-drive/projects/<repo>/<asset>` layout above.

A copy is a **checkout** of its system of record. The record is where the asset is official;
local, a sync host and a working copy on the archive are checkouts of it.

## The rule that makes nuking fair

> A checkout of an asset whose system of record is elsewhere and **verified** may be deleted
> once its lease expires, no questions asked.

An asset with no record, or whose system of record is `this`, is **never deleted by policy**: it
is flagged, and a person decides. Everything below serves this one rule: the record says where
the official copy is, `verified` says someone matched counts or hashes there, the lease says how
long the working copy may stay.

## The record: `asset.json`

One small file at the top of the asset's folder. Minimal; omit what does not apply.

```json
{
  "designation": "checkout",
  "record": "archive:store-snapshots/blocks-2026-11-08",
  "verified": "2026-11-08",
  "owner": "block-store, documents track",
  "purpose": "the live store, read by documents and best-blocks",
  "rebuild": "restore from the record; hours (27 GiB over USB)",
  "budget": "30 GiB",
  "lease": { "who": "documents track", "why": "stage-c build", "until": "2026-11-20" }
}
```

| Field | Meaning |
| --- | --- |
| `designation` | `keep`, `archive`, `cache`, `scratch`, `checkout` or `sync` (below) |
| `record` | where the asset is official: `github:<repo>`, `hf:<repo>@<rev>`, `archive:<path under .archive/>`, `gdrive:<rclone path on the repo's Drive>` (a verified copy elsewhere, like `archive:`; the doctor checks only the form, never reaches Drive), `external:<who>` (another repo's data we only read), or `this` (the only copy) |
| `verified` | `YYYY-MM-DD`: the day a copy at `record` was matched by file count and size, or by hash (`storage.md`). No date, not verified |
| `owner` | repo and track |
| `purpose` | what it is and who reads it (the readers, found by content, not by full path) |
| `rebuild` | the command and cost (`free`, `minutes`, `hours`, `network`); required for a `cache` |
| `budget` | optional size cap, `"10 GiB"`; only budgeted assets are measured |
| `lease` | `who`, `why`, and `until` (a date) or `closes` (a ticket id, ends when it is in `tickets/closed/`) |

**Designations** (the four from `disk-upkeep`, plus the tiers):

| Designation | Meaning | Needs | Deleted when |
| --- | --- | --- | --- |
| `keep` | official here, or the only copy | a reason in `purpose` | never, without the owner |
| `archive` | cold, queued to move to the archive | a verified `record` | the copy is verified there and every reader is repointed |
| `cache` | rebuildable | `rebuild` | cost `free` or `minutes`: any time; else the owner's burndown order |
| `scratch` | throwaway output of a job | a `lease` | the lease ends |
| `checkout` | a working copy of an asset recorded elsewhere | a verified `record` and a `lease` | the lease ends: nuke it |
| `sync` | a copy on a sync host (a destination, not a record) | a `record` | with the job; the host pulls it again |

## Scratch leases

Set `lease.until` to three calendar days from the day you write the record by default. The
standard maximum is seven days from writing or renewal. A family's `Max lease` column can set
its own cap in whole days. Use the shorter lease when the family's cap or the job calls for it.
For a renewal, edit `until` and say why in that day's log.

A candidate run's scratch ends at the promote or drop decision, or at the dated deadline,
whichever comes first. If a ticket tracks the decision, add `lease.closes` alongside `until`.
Keep the dated deadline within seven days and any shorter family cap either way. At promotion,
move the outputs worth keeping to their recorded home before clearing the scratch.

Checkouts and caches follow their existing retention rules and any policy in the repo's table.

## Where the record lives: the folder, or the tracked table

- **`asset.json` in the folder** for a run or work folder, a checkout, anything with its own
  lease. It travels with the folder.
- **A row in the repo's tracked `docs/storage.md`** for families and fixed spots, and **for any
  folder that code reads whole** (globbed or hashed as an input: a file added there can change a
  cache identity), and for a symlink (its target is someone else's; never write through it).
  `.local/` is gitignored, so the tracked table is the only record that survives a fresh clone.

The table is a markdown table with `Path` and `Designation` columns and optionally `Record`,
`Verified`, `Owner`, `Rebuild`, `Budget`, `Lease`, `Max lease`. A path ending `/*` means "every child of this
folder is an asset": with a designation (`cache`, `scratch`...) the row covers them all; with
`family` each child needs its own `asset.json` or row. A budget on a `/*` row caps the whole
folder. An asset's own budget still applies. The storage doctor reads the table, so keep the
column names.

A folder matched by neither a record nor a row is **undesignated**, which is a violation.

## The storage doctor

`yarn repo-doctor storage` (`--json`): lists the assets under `.local/` and the archive's top
level against the records and the table. Read-only, quick (it measures only budgeted paths), and
it skips an unmounted archive. It reports undesignated assets, including unrecorded folders
within families, bad records, checkouts whose record is unverified, missing or expired leases
(including per-job `asset.json` records nested under `.local/work/*` containers such as
`.local/work/gpu-host/<job>`), scratch leases over their cap, and assets or families over their
own budgets. **"The storage doctor is green" means every asset is on policy.** It never deletes
unless given `--expire --apply`.

`yarn repo-doctor storage --expire` (`--apply`, `--include-weights`): acts on expired `scratch`
leases. Dry run by default (prints paths, GiB, and skipped items); `--apply` deletes them.
Always skips symlinks, sole copies (`record: "this"`), folders a model registry references
(`.archive/models/*/registry.json` and every `registry.lock.json`; all folders while a registry is
unreadable), and folders holding model weights unless `--include-weights` is passed.

**Save, then delete** is the way to expire anything that is not plainly junk: add
`--save-to "gdrive,root_folder_id=root:projects/<repo>/expired"`. Each expired `.local` folder is
packed, checked file by file, uploaded, checked again on Drive and only then deleted; a folder that
code still names, or that could not be saved, stays. Read the dry run first (leave out `--apply`). A repo names this command `yarn storage:expire`, and
[scripts/daily-expire.sh](../scripts/daily-expire.sh) `install <repo>...` runs it daily on a Mac
(`uninstall` stops it; log `~/Library/Logs/vibes-storage-expire.log`), after the machine's own
clean-up ([agent-cli-state.md](agent-cli-state.md)) and with the repo's local jobs
([agent-temp.md](agent-temp.md)). In a repo with a fetch cache it first files on Drive what was written only
there (`vibes_store.cache file --unfiled`), then evicts. Then come the lasting hosts' retention pass, a weekly Drive check and
one table of every place (the scheduler's `docs/storage.md`). So a lease date is a promise: renew `until` on anything still in
use.

## Backup scope: Time Machine follows the designation

Time Machine copies a changed file whole, so a rebuildable folder costs the backup again at every
change. The storage doctor excludes by the record (`packages/repo-doctor/src/storage/backup-scope.ts`):

| What | Time Machine |
| --- | --- |
| `node_modules`, `.venv`, `.yarn/cache`, any folder with a `CACHEDIR.TAG` (repo root and every workspace) | excluded |
| the fetch cache of Drive (`storage/homes.json`) | excluded: Drive has it |
| `.local/` asset designated `cache`, `checkout` or `scratch` (a `.local/cache` row included) | excluded |
| `keep` marked `Backup` = `no` in the table, or `"backup": false` in `asset.json` (a signed-in browser profile) | excluded: it stays on this machine alone |
| any other `keep`, `archive`, `sync`, a working database (`.local/store`) | backed up |
| anything undesignated | backed up, and its folder is not excluded as a whole |
| the shared caches (`~/.cache`, `~/.yarn/berry`, `~/.npm/_cacache` and the like) | excluded |

The coarsest folder whose every asset qualifies is excluded (`.local/work`, not its hundreds of
children); one `keep` inside makes it the qualifying children instead. An exclusion is a mark on the
folder (`tmutil addexclusion`, no sudo), so **a folder deleted and made again has lost it**. The tools
put it back, and you do nothing: the post-commit hook for `node_modules`, `.venv` and tool caches, and
the nightly pass for every project on the machine and the shared caches (`yarn repo-doctor machine
--backup-scope --apply`). `yarn repo-doctor storage` warns `storage-backup-scope` in between. Undo one
with `tmutil removeexclusion <path>`. Without `tmutil` (Linux, CI) all of it is a no-op.

## Tagging procedure (a low-low agent, one asset at a time)

You tag; you do not move, delete or publish. Input: one path the doctor flagged.

1. Run the doctor and read your path's line. Read the repo's `docs/storage.md` and the
   folder's `AGENTS.md` for the tier (`.local/AGENTS.md` or `.archive/AGENTS.md`).
2. Find the asset's row in the repo's storage catalogue, if it keeps one (opt-in; its
   `docs/storage.md` says where, e.g. a TSV under `.devnotes/projects/`). The catalogue's columns
   for producer, readers, rebuild, other copies and proposed tier fill most fields. No
   catalogue or no row: `ls` the folder, read its README, grep the repo for the folder's last
   segment to find readers. Never open a database (`*.sqlite`).
3. Pick the designation from the proposed tier: hot local data is `checkout` when its record is
   verified and `keep` (record `this`) while it is the only copy; a local cache is `cache`; a
   delete candidate is `scratch` with a deadline under the scratch lease policy; archive is `archive`; HF is
   `archive` with the HF destination in `purpose`. The tier skills add their defaults.
4. Set `record` only to a copy the catalogue (or a log line) names. Set `verified` only if the
   catalogue or a log line says the copy was matched (a sha manifest, counts and sizes), with that
   day. When you cannot confirm a copy, **leave `record` and `verified` out or set `this`**; do not
   guess.
5. Write `asset.json` in the folder, or a row in `docs/storage.md` if code reads the folder
   whole, it is a file, or it is a symlink. A lease needs `who`, `why` and an expiry: take the
   catalogue's `proposed_retention` within the applicable limit. For scratch use the dated
   default above when the catalogue gives none. For a checkout with no proposal, use the
   ticket that made it or 14 days from today.
6. If the catalogue's `unsure` column has a question, or the readers are not clear, **write the
   record as far as you can and add the question to the owning track's Now** (one line:
   path, question); do not decide it.
7. Re-run the doctor; your path is gone from the findings, or the line says what is still
   missing. Report one line: path, designation, record, question if any.

## Doctor procedure (a mid-low agent, one asset at a time)

Input: one tagged asset (the track's next row). Decide one of four and do it, per the tier
skill (`local-upkeep` Doctor, `archive-upkeep` Doctor):

| Decision | When |
| --- | --- |
| **move** | it is in the wrong place (a hot dataset under `.local/` root, an archive folder at the wrong level) |
| **migrate** | it is official only here and has value: copy to the archive (or a sync host), verify, repoint every reader, record it |
| **publish** | a model or label dataset: to a private HF repo (`archive-upkeep`, Publish), verify, record `hf:<repo>@<rev>` |
| **delete** | a checkout with a verified record and an expired lease, or scratch past its lease, or an archive folder the doctor proves nothing reads |

Rules: one asset at a time; read the readers by content first; verify before any delete (file
count and size, or hash); never delete a sole copy or an asset whose record is `this`; never
touch another repo's files (a change there is a proposal in its notes); log what you did and the
logical bytes freed; leave the record updated (a published asset's record points at HF, a
migrated one at the archive). When the policy does not decide it, write the question on the
track and move to the next asset.
