---
name: disk-upkeep
description: Keep the owner's disks usable in vibes-style repos - what each kind of data gets on the Mac by default (references/contract.md - read it before a step that writes more than about 1 GiB, or starts a new store, cache, image set, label file or work folder), the free-space floor, what to do on a disk warning (measure unique bytes, one burndown ticket with a row per item, the tools' own prunes and old untouched folders first), a designation, retention and rebuild cost for every large folder or asset (keep, archive, cache, scratch), archiving with every reader repointed, model and package caches that are never burn-down items, agent-CLI state (Codex, agy, Claude), why df lags (Time Machine local snapshots, APFS clones), the accounting check, Chrome code-sign clones and $TMPDIR test leaks in /private/var/folders, the session's own leftovers, and what is never touched without the owner, plus the asset record (asset.json), leases, the storage doctor and the tagging procedure (references/asset-record.md). Use on a disk warning or "disk is full", when a scan finds a big undesignated folder, before archiving a folder, when creating a work folder or cache that will grow, or at the end of a job that made scratch.
---

# Disk upkeep

This skill owns the machine-wide free-space floor, the disk-warning burndown path, asset
designations, and session leftover cleanup across vibes-style repos. It exists so disk warnings
turn into tracked burndowns rather than ad-hoc scans, and so every large folder has an explicit
designation instead of an accidental delete. It teaches how to check the floor, run a disk-warning
burndown, classify and archive assets, and clean up session leftovers.

- **About to make data of any kind** (a dataset, a cache, pictures, labels, job inputs or outputs, an
  environment, a second checkout): read [references/contract.md](references/contract.md) first. One table
  says what to do and what may stay on the Mac; the rest of this skill is for when it went wrong.
- **Where files go and how copies are verified:** read
  [toolchain storage](../toolchain/references/storage.md) when you need to know where files belong
  or how a copy is verified.
- **Local and archive tier ceremonies:** read [local-upkeep](../local-upkeep/SKILL.md) when
  managing `.local/` folders, checkouts, or leases; read [archive-upkeep](../archive-upkeep/SKILL.md)
  when managing `.archive/` folders, publishing, or deleting archive data.
- **Designations, rebuild costs, and model/package caches:** read
  [references/designations.md](references/designations.md) when classifying a large folder or
  checking cache exceptions.
- **Archiving a folder:** read [references/archiving.md](references/archiving.md) when moving an
  old untouched folder to the archive and repointing its readers.
- **Asset records (`asset.json`), leases, backup scope, and storage doctor:** read
  [references/asset-record.md](references/asset-record.md) when tagging, leasing, or checking assets.
- **Machine disk survey:** read [references/survey.md](references/survey.md) when running a
  read-only machine-wide survey.
- **Agent-CLI state:** read [references/agent-cli-state.md](references/agent-cli-state.md) when
  checking or pruning what Claude Code, Codex, agy and Grok keep (`yarn repo-doctor machine`), or
  writing a script that calls one in bulk.
- **Machine leaks in `/private/var/folders`:** read
  [references/machine-leaks.md](references/machine-leaks.md) when `du` is far below `df` or when
  sweeping Chrome code-sign clones and `$TMPDIR` test leaks.
- **Agents' temp files (`/private/tmp/claude-<uid>`):** read
  [references/agent-temp.md](references/agent-temp.md) at every disk check, before making a checkout
  or environment in a scratchpad, and when finishing a job that did.
- **Orphaned processes:** read [work-loop processes](../work-loop/references/processes.md) when
  checking for or killing orphaned background processes.

## The floor

**15 GiB free on the internal drive**, on every machine and for every repo on it (owner,
2026-11-09: "No repo can operate on a dev machine that is crashing due to a full disk"). It is
one machine-wide floor, not a repo setting: a repo's `AGENTS.md` cannot lower it or opt out, and
may raise it for its own jobs (a job that writes tens of GiB says how much headroom it needs).
Check with `df -h /` before heavy work and after any big run. Below the floor, stop starting new
heavy jobs and burn down.

## Why it comes back, and what stops it

Four places fill up: the Mac, the job host, Drive, and agents' temp files. Cleaning one by hand lasts days
([ADR 0006](../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md) has the
measurements). What holds is:

| Cause | What stops it |
| --- | --- |
| Folders with no end date, or skipped because code names them | a lease on everything outside Drive; the nightly pass files and removes them |
| Practice runs kept beside the real one | a smoke or burn-in folder goes a day after it ends |
| Results relayed through the Mac | the job reads and writes Drive itself; a repo turns on `requireDrive` in `scheduler.json` |
| No limit, so nobody notices | **10 GiB per project folder on the Mac**, everything in it counted (owner, 2026-12-25); the nightly pass names each one over it. Every other place has a budget too: over it, caches are evicted, then new full runs are refused |
| Idle agent worktrees | the nightly pass removes clean, unused ones and keeps their branches |

**A date alone does not hold the 10 GiB:** a busy project writes more in a week than a week's leases
let go. So each project's `docs/storage.md` has a table of what leaves first when the project is over
(repo-doctor `docs/storage.md`, "A project over its size"): the nightly pass saves the longest unused
folders to Drive, checks them, and removes them until the project fits. Used in the last day stays. A
folder that must stay gets a `stays until` row, not a longer lease. `.local/saved-to-drive.tsv` says
where each one went. New work goes in a folder that a `leaves` row covers.

Drive's expired scratch under `jobs/`, `work/`, `scratch/` and `expired/` is deleted nightly, to its
trash (`storage --gdrive --fix`, 3 days past the lease):
renew `lease.until` on a work folder still in use.

`vibes-scheduler places` (0.34 and later) prints one table of every place, its size and its budget. Look there first.

## On a disk warning

1. **Measure unique bytes.** Run `df -h /`, then one `du -sk a b c ...` over the known spots
   ([references/survey.md](references/survey.md) and the repo's `docs/storage.md`), sorted. Use
   one call, because `du` counts a hard-linked file once per call: separate calls count it in every
   folder that links it (e.g. tecmo's hard-linked model copies read 1.7 GiB and were 0 unique
   bytes). Do not walk the whole disk.
   **Always include the agents' temp folder**, `/private/tmp/claude-<uid>`: it is outside every repo,
   so no storage doctor or `storage:expire` sees it
   ([references/agent-temp.md](references/agent-temp.md)).
   **Accounting check:** compare the `du` sum with the `df` used figure. A gap over about 10%
   means measure `/private/var/folders/<..>/{T,X,C}` next (`find` and prefix counts for huge
   folders: [references/machine-leaks.md](references/machine-leaks.md)). Snapshots are never the
   explanation for a gap (step 4). Start from the latest machine survey in vibes-repo
   `.devnotes/notes/` (`261111-machine-disk-survey.md`, with a re-runnable Commands section);
   write a new dated one each time.
2. **One burndown ticket** on the owning track (or the holding track), with a TSV of one row per
   item over policy: `path`, `unique GiB`, `designation` (or a suggested one), `action`,
   `evidence` (the newest file, the readers found). A producer that leaks gets its own ticket
   (step 6).
3. **Burn down, biggest first.** Run each tool's own prune or retention command before a hand
   delete: it knows its locks, its indexes, and what is live. Then remove expired scratch
   (see [scratch leases](references/asset-record.md#scratch-leases)), then
   archive old untouched folders ([references/archiving.md](references/archiving.md)). Never delete
   a folder a model registry references: move the files and repoint the registry first. Log the
   logical bytes each item freed.
   On a job host (the 5090), delete folders with `vibes-scheduler host rm PATH...` (link guard,
   `--replica-of` proof, the host's cleanup log), never by hand; `vibes-scheduler storage` is the
   host's and Drive's doctor.
4. **`df` lags, and that is fine.** Time Machine's hourly local snapshots hold deleted and
   rewritten blocks for about a day, then macOS reclaims them. This is working as intended and
   wanted (owner, 2026-11-11: "It's just how it is and it's fine and good"): not a mystery, not a
   cause, not a thing to investigate, exclude, fix, or report on. Report the logical bytes freed;
   the `df` change follows by itself. Thinning is the owner's call: give the command, never run
   it. The one design rule it implies: a job that rewrites a big file needs headroom for the
   rewrite (no in-place `VACUUM` of a store near the free space).
5. **Record what you learned** in the repo's storage doc, so the next scan starts there.
6. **Fix the source** when a producer leaks (a tool that never cleans up). A cleanup without the
   fix comes back in days. Ticket the fix on the producer's track.

## An undesignated asset is a policy violation

Every large folder or file needs a designation
([references/designations.md](references/designations.md)). Do not delete an undesignated asset on
the spot. Add a row to the burndown ticket (or file one on the owning track) with the path, size,
and a suggested designation. The only exceptions:

- it is your own scratch (you made it this session, and nothing cites it), or
- the storage doc lists it as a cache whose rebuild cost is `free` or `minutes`.

Anything else waits for its owner or the owner. A suggested designation is enough to move the row
along; the owner can accept it in one line.

## The session's own leftovers

Clean these as you finish, and when a warning names them:

- **Your scratchpad** (`/private/tmp/claude-<uid>/<project>/<session>/scratchpad` in Claude Code; the rig-neutral idea is the session's own scratch folder, see [adapters](../delegate/references/adapters.md)):
  part of every job's finish, not only of a warning. Remove the checkouts, worktrees, environments,
  downloads and job outputs you made there as soon as the step that needed them ends, and look at
  its size before your final report. macOS removes only what nobody touched for three days. How, and what to do about other
  sessions' folders: [references/agent-temp.md](references/agent-temp.md).
- **`$TMPDIR`** (`/var/folders/.../T/`): folders a finished tool left behind are scratch. Tests
  must remove their temp folders; a test leak is a producer ticket.
- **Chrome code-sign clones** (`/var/folders/.../X/com.google.Chrome.code_sign_clone/`): branded
  Google Chrome copies its app bundle (2.2 GB) at each launch and leaks it when killed. Check
  live clones with `lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u`; every
  other clone is scratch. Fix the producer: Chrome for Testing, Chromium, or the headless shell
  for agents, a clean shutdown, and a sweep
  ([references/machine-leaks.md](references/machine-leaks.md)).
- **uv cache:** run `UV_CACHE_DIR=<cache> uv cache prune --force` once per cache (a repo may set
  its own). A uv job nearly always holds the lock, and the forced prune is still safe (owner:
  "uv is always blocked. use force. this has been done before").
- **Time Machine local snapshots:** `tmutil thinlocalsnapshots / <bytes> 4`: suggest, never run.
  Backups follow the designation: `cache`, `checkout`, `scratch`, `.venv`, `node_modules` are
  excluded, `keep` is not; `yarn repo-doctor storage --apply-backup-scope` (also
  `vibes-hooks install`) applies it, since a recreated folder loses the sticky exclusion
  ([references/asset-record.md](references/asset-record.md)).
- **Processes:** pools and servers a job left running hold memory, not disk; see
  [work-loop processes](../work-loop/references/processes.md).
- **A delete the harness refuses:** if a permission layer (such as Claude Code's auto mode) refuses
  deletes outside the repo, even of designated scratch and sweeps of `/var/folders`, do not work
  around it. Put the exact command in the report and ticket for the owner.

## Never touched without the owner

- the corpus and anything reached through a symlink (`realpath` first); Drive's trash
  (`rclone cleanup` empties the whole account's); `.archive/` deletes follow
  [archive-upkeep](../archive-upkeep/SKILL.md) (a proven duplicate, superseded, or dead folder,
  never a sole copy)
- another repo's data (its files are its own; e.g. tecmo's)
- anything undesignated that is not your scratch or a cheap documented cache
- model weights and checkpoints, label ledgers, databases that are the only copy
- an app's live database ([references/agent-cli-state.md](references/agent-cli-state.md))

## Prior art

`tecmo-super-bowl`'s `docs/storage.md` is the worked example of the table (per-model Hugging Face
readers, Codex, an "If low on disk" column), and its `tools/local-storage` has run directories,
caps, `local:archive`, and `local:restore`. Use a repo's tools where it has them; this skill is
the policy that does not depend on them.
