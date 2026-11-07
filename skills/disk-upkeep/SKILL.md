---
name: disk-upkeep
description: Keep the owner's disks usable in vibes-style repos - the free-space floor, what to do on a disk warning (measure, then burn down ticketed items biggest first), a designation and retention period for every large folder or asset (keep, archive, rebuildable cache, scratch), what counts as a policy violation, the session's own leftovers (scratchpad, /private/tmp/claude-501, $TMPDIR, uv cache, Time Machine snapshots), and what is never touched without the owner. Use on a disk warning or "disk is full", when a scan finds a big undesignated folder, when creating a work folder or cache that will grow, or at the end of a job that made scratch.
---

# Disk upkeep

> "We keep hitting these and doing scans and finding the same problem spots. We clean up a
> little more each time." (owner, 2026-11-07)

A disk warning is not a reason for another ad-hoc scan. It is a reason to burn down tickets, so
the next warning finds fewer problems. The fix for a problem spot is a designation, not a delete.

`toolchain/references/storage.md` says where files go. This skill says how long they stay and
who may remove them.

## The floor

The repo's AGENTS.md sets it. football-scans keeps 15 GiB free on the internal drive. Check with
`df -h /` before heavy work and after any big run. Below the floor, stop starting new heavy jobs
and burn down.

## On a disk warning

1. **Measure first.** `df -h /`, then `du -sk` of the known spots (the list below and the repo's
   storage doc), sorted. Do not walk the whole disk.
2. **Ticket what is over policy.** One ticket per item, on the owning track (or the holding
   track). The ticket names the path, size, and the designation it needs.
3. **Burn down one item at a time, biggest first.** Designate it, then act on the designation
   (archive and verify, delete, or keep). Log the free space before and after.
4. **Record what you learned** in the repo's storage doc, so the next scan starts there.
5. **Fix the source** when a producer leaks (a tool that never cleans up). A cleanup without the
   fix comes back in days. Ticket the fix on the producer's track.

## Designations

Every large folder or file (over about 500 MB, or any folder that grows with each run) has one:

| Designation | Meaning | Delete when |
| --- | --- | --- |
| `keep` | cannot be rebuilt, or is in use. Says where and why. | never, without the owner |
| `archive` | cold but worth restoring. Names the drive and folder. | after the copy is verified there |
| `cache` | rebuildable. Names the command that rebuilds it. | any time |
| `scratch` | throwaway output of a session or job | the session or job ends, or its expiry date |

Each has a **retention**: a date or an event ("expires 2026-11-20", "when ticket 261101-x closes",
"keep while v9 is production"). A `keep` with no reason is a `scratch` that nobody owns.

Archive is rare: "archive only what has a real recovery or read scenario; delete what nothing
will ever read or restore" (owner, 2026-10-25, tecmo). Verify the copy before deleting the source
(`storage.md`).

### Where the designation lives

Two places, each with one job:

- **A `README.md` at the top of the folder** for a run or work folder (`.local/work/<slug>/`).
  First line: `designation: scratch; expires 2026-11-20; made by ticket 261101-x`. It travels with
  the folder, and a later session finds it with `cat` when it meets the folder. Whoever makes the
  folder writes it. A table cannot do this: nobody updates it when the folder is made.
- **A table in the repo's tracked `docs/storage.md`** for families and fixed spots
  (`.local/store/`, `.local/cache/<tool>/`, `~/.cache/huggingface`): path pattern, designation,
  rebuild command, owner track. `.local/` is gitignored, so the tracked table is the only
  designation that survives a fresh clone.

A folder matched by the table needs no README. A folder matched by neither is undesignated.

## An undesignated asset is a policy violation

Do not delete it on the spot. File a ticket on the owning track (or the holding track) with the
path and size, and give it a suggested designation. The only exceptions:

- it is your own scratch (you made it this session, and nothing cites it), or
- the storage doc lists it as a rebuildable cache.

Anything else waits for its owner or the owner. A suggested designation is enough to move the
ticket along; the owner can accept it in one line.

## The session's own leftovers

Clean these as you finish, and when a warning names them:

- **Your scratchpad** (`/private/tmp/claude-501/<project>/<session>/scratchpad`). Delete large
  files you made when the job ends. Other sessions' scratchpads are theirs: ticket, don't delete.
- **`/private/tmp/claude-501/<project>/`**: session folders accumulate (1 GB per busy session).
  Old ones, with no live session, are the owner's to clear; suggest it.
- **`$TMPDIR`** (`/var/folders/.../T/`): tools leak folders here. rig-core `rig-reviewer-*`
  folders leaked about 900 MB on 2026-11-07; rig-core is being fixed to delete them. Folders a
  finished tool left behind are scratch.
- **uv cache.** `uv cache prune` is safe.
- **Time Machine local snapshots.** `tmutil thinlocalsnapshots / <bytes> 4` can free a lot, but
  it is the owner's call: suggest it, never run it.

## Never touched without the owner

- the corpus, `.archive/`, and anything reached through a symlink (`realpath` first)
- another repo's data (tecmo's files are tecmo's)
- anything undesignated that is not your scratch or a documented cache
- model weights and checkpoints, label ledgers, databases that are the only copy

## Survey

A survey is read-only: the `du` list plus a TSV of `repo, path, size, designation, suggested,
owner/track, note`. The first one is `.devnotes/reports/261107-disk-survey.tsv` in vibes-repo.
Spots to measure: each repo's `.local/` and its subfolders, `~/.cache`, `~/Library/Caches`,
`/private/tmp/claude-501/*`, `$TMPDIR`.

## Prior art

tecmo-super-bowl has the `artifact-retention` track, `docs/core/features/artifact-retention.md`
and `tools/local-storage` (run directories, caps, `local:archive` and `local:restore`). Its
burndown of 2026-10-14 got stuck at 37 GB free and the disk has hit the floor again since
(`261025-disk-growth-leaks-and-local-prune`). Use its tools where a repo has them; this skill is
the policy that does not depend on them.
