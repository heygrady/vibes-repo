---
name: disk-upkeep
description: Keep the owner's disks usable in vibes-style repos - the free-space floor, what to do on a disk warning (measure unique bytes, one burndown ticket with a row per item, the tools' own prunes and old untouched folders first), a designation, retention and rebuild cost for every large folder or asset (keep, archive, cache, scratch), archiving with every reader repointed, model and package caches that are never burn-down items, agent-CLI state (Codex, agy, Claude), why df lags (Time Machine local snapshots, APFS clones), the accounting check, Chrome code-sign clones and $TMPDIR test leaks in /private/var/folders, the session's own leftovers, and what is never touched without the owner, plus the asset record (asset.json), leases, the storage doctor and the tagging procedure (references/asset-record.md). Use on a disk warning or "disk is full", when a scan finds a big undesignated folder, before archiving a folder, when creating a work folder or cache that will grow, or at the end of a job that made scratch.
---

# Disk upkeep

> "We keep hitting these and doing scans and finding the same problem spots. We clean up a
> little more each time." (owner, 2026-11-07)

A disk warning is not a reason for another ad-hoc scan. It is a reason to burn down a ticket, so
the next warning finds fewer problems. The fix for a problem spot is a designation, not a
delete. The target is what is old and unread: research and model folders nobody has touched in
weeks, scratch past its expiry. Archiving "old research/model folders" is "more what I had in
mind" (owner, 2026-11-07). The caches the repos' tools read are not the target.

`toolchain/references/storage.md` says where files go and how a copy is verified. This skill
says how long they stay and who may remove them.

## The floor

**15 GiB free on the internal drive**, on every machine and for every repo on it (owner,
2026-11-09: "No repo can operate on a dev machine that is crashing due to a full disk"). It is
one machine-wide floor, not a repo setting: a repo's `AGENTS.md` cannot lower it or opt out, and
may raise it for its own jobs (a job that writes tens of GiB says how much headroom it needs).
Check with `df -h /` before heavy work and after any big run. Below the floor, stop starting new
heavy jobs and burn down.

## On a disk warning

1. **Measure unique bytes.** `df -h /`, then one `du -sk a b c ...` over the known spots
   (Survey, below, and the repo's storage doc), sorted. One call, because `du` counts a
   hard-linked file once per call: separate calls count it in every folder that links it
   (e.g. tecmo's hard-linked model copies read 1.7 GiB and were 0 unique bytes). Do not walk the
   whole disk.
   **Accounting check:** compare the `du` sum with the `df` used figure. A gap over about 10%
   means measure `/private/var/folders/<..>/{T,X,C}` next (`find` and prefix counts for huge
   folders: [references/machine-leaks.md](references/machine-leaks.md)). Snapshots are never
   the explanation for a gap (step 4). Start from the latest machine survey in vibes-repo `.devnotes/reports/`
   (`261111-machine-disk-survey.md`, with a re-runnable Commands section); write a new dated one
   each time.
2. **One burndown ticket** on the owning track (or the holding track), with a TSV of one row per
   item over policy: path, unique GiB, designation (or a suggested one), action, evidence (the
   newest file, the readers found). A producer that leaks gets its own ticket (step 6).
3. **Burn down, biggest first.** Each tool's own prune or retention command before a hand delete:
   it knows its locks, its indexes and what is live. Then expired scratch, then old untouched
   folders to archive (Archiving, below). Log the logical bytes each item freed.
4. **`df` lags, and that is fine.** Time Machine's hourly local snapshots hold deleted and
   rewritten blocks for about a day, then macOS reclaims them. This is working as intended and
   wanted (owner, 2026-11-11: "It's just how it is and it's fine and good"): not a mystery, not
   a cause, not a thing to investigate, exclude, fix or report on. Report the logical bytes
   freed; the `df` change follows by itself. Thinning is the owner's call: give the command,
   never run it. The one design rule it implies: a job that rewrites a big file needs headroom
   for the rewrite (no in-place `VACUUM` of a store near the free space).
5. **Record what you learned** in the repo's storage doc, so the next scan starts there.
6. **Fix the source** when a producer leaks (a tool that never cleans up). A cleanup without the
   fix comes back in days. Ticket the fix on the producer's track.

## Designations

Every large folder or file (over about 500 MB, or any folder that grows with each run) has one:

| Designation | Meaning | Delete when |
| --- | --- | --- |
| `keep` | cannot be rebuilt, or is in use. Says where and why. | never, without the owner |
| `archive` | cold but worth restoring. Names the drive and folder. | the copy is verified there and every reader is repointed |
| `cache` | rebuildable. Names the command that rebuilds it, and its cost. | cost `free` or `minutes`: any time; otherwise in the owner's burndown order |
| `scratch` | throwaway output of a session or job | the session or job ends, or its expiry date |

**Rebuild cost** is `free` (the tool refetches on its own), `minutes`, `hours` (a release
cache, an embedding store) or `network` (a re-download that needs an authorized task, often
shared with another repo). Something bought by the hour (paid labels, model outputs) is not a
cache at all: it is `keep`.

Each designation has a **retention**: a date or an event ("expires 2026-11-20", "when ticket
261101-x closes", "keep while v9 is production"). A `keep` with no reason is a `scratch` that
nobody owns.

- **Age is last use.** The newest file's mtime
  (`find <dir> -type f -exec stat -f '%m %N' {} + | sort -n | tail -1`), plus whether code or an
  open ticket names the folder. A folder's own mtime moves when a README is written, and APFS
  updates atime lazily: neither is evidence.
- **The designation follows the reader.** A live model under `scratch/` is `keep`, and the
  burndown row proposes moving it where it belongs.
- **Model and package caches are keep-and-ignore**, never burn-down items:
  `~/.cache/huggingface`, a repo's `HF_HOME`, `~/.cache/uv`, a repo's `.local/cache/uv`, and the
  other package managers' caches. Owner, 2026-11-07: "hugging face and uv are not the issue. we
  need to document what is used in hugging face and silence this false alarm." The storage doc
  lists each model once, with its readers and the repos that share the cache, and a scan skips
  them. A package cache is pruned with its own command (Session leftovers); a model goes only
  when it is known dead, with no reader in any repo that shares the cache. `hub/blobs` is
  huggingface_hub's shared-blob store for the cached models, not a stray.

### Archiving a folder

Archive is rare: "archive only what has a real recovery or read scenario; delete what nothing
will ever read or restore" (owner, 2026-10-25, tecmo). Most of the work is finding the readers:

1. **Find every reader by content, not by full path.** Code builds paths from segments
   (`local_path("research", "project-50", "claim-heal-v1")`), so grep for the folder's last
   segment too, and read the newest build and release manifests. A folder a current manifest
   names is `keep` (e.g. tecmo's span builder read the paid ledgers of a folder only a status page
   seemed to cite).
2. **Copy and verify** (`storage.md`).
3. **Repoint every reader** to the archive through the repo's archive-path helper: code
   constants, app scan roots, job specs, model cards. Run the repo's path guards and its check.
4. **Then delete the source.** Size the repoint in the burndown row; it is often bigger than
   the copy (five folders, about 30 readers, in tecmo's first pass).

### Where the designation lives

An **asset record** (`asset.json` in the folder) or a row of the repo's tracked `docs/storage.md`
(families, fixed spots, folders that code reads whole, symlinks). The format, the lease and the
tiers are in [references/asset-record.md](references/asset-record.md); `yarn repo-doctor storage`
checks them (`yarn pkg-doctor storage` until the repo adds `@heygrady/repo-doctor`). The old
first-line README designation is superseded: write `asset.json` instead.

The owner's storage policy (2026-11-08) sits on top of this skill: the local folder ceremony is
`local-upkeep`, the archive's is `archive-upkeep`. Both use the designations, the never-touched
list and the burndown here, and both take the record, lease, tagging and doctor procedures from
the reference. A checkout whose record is verified is nuked when its lease ends.

## An undesignated asset is a policy violation

Do not delete it on the spot. Add a row to the burndown ticket (or file one on the owning track)
with the path, size and a suggested designation. The only exceptions:

- it is your own scratch (you made it this session, and nothing cites it), or
- the storage doc lists it as a cache whose rebuild cost is `free` or `minutes`.

Anything else waits for its owner or the owner. A suggested designation is enough to move the
row along; the owner can accept it in one line.

## Agent-CLI state

Headless agent runs grow `~/.codex` (`sessions/`, `state_*.sqlite`, `thread_history_*.sqlite`),
`~/.gemini/antigravity-cli` and `~/.claude/projects` with every thread (`agy-jobs` skill).

- **Never edit, vacuum or delete an app's live database.** The app holds it open, so a hand edit
  corrupts it or is undone. Codex's databases stay (owner, 2026-11-07: "those databases can
  stay").
- **Mining threads persist nothing.** Run them ephemeral (`codex exec --ephemeral`), or delete
  each thread after its answer through the app's CLI (`codex delete --force <id>`). This is a
  fix on the producer's track, not a cleanup.
- **Claude headless runs** use `--no-session-persistence`, or (when a diagnostic resume follows)
  remove their own transcript project on release; the `rig-reviewer` transcripts leaked 535 MB
  by 2026-11-11 (vibes-model rig-core). agy has no ephemeral flag or delete command: a gap.
- **History files the app has finished with are scratch**: prune them by age with the repo's
  tool or the app's own command.

## The session's own leftovers

Clean these as you finish, and when a warning names them:

- **Your scratchpad** (Claude Code's is `/private/tmp/claude-<uid>/<project>/<session>/scratchpad`).
  Delete large files you made when the job ends. Other sessions' scratchpads are theirs: a row.
- **`/private/tmp/claude-<uid>/<project>/`**: session folders pile up (1 GB per busy one); the
  owner clears old ones.
- **`$TMPDIR`** (`/var/folders/.../T/`): tools leak folders here (e.g. rig-core's `rig-reviewer-*`,
  about 900 MB on 2026-11-07). Folders a finished tool left behind are scratch. **Test leaks:**
  tests that `mkdtemp` and never clean up made 319,000 entries, 19 GB, on 2026-11-11 (`ls *`
  fails). Tests must remove their temp folders; the leak is a producer ticket.
- **Chrome code-sign clones** (`/var/folders/.../X/com.google.Chrome.code_sign_clone/`): branded
  Google Chrome copies its app bundle (2.2 GB) at each launch, leaked when killed (40 clones,
  88.8 GB, 2026-11-11). The running Chrome holds its own open:
  `lsof -c Google | grep -o 'code_sign_clone\.[A-Za-z0-9]*' | sort -u`; every other clone is
  scratch. Fix the producer: Chrome for Testing, Chromium or the headless shell for agents, a
  clean shutdown, a sweep (references/machine-leaks.md).
- **uv cache.** `UV_CACHE_DIR=<cache> uv cache prune --force`, once per cache (a repo may set
  its own). A uv job nearly always holds the lock, and the forced prune is still safe (owner:
  "uv is always blocked. use force. this has been done before").
- **Time Machine** local snapshots: `tmutil thinlocalsnapshots / <bytes> 4`: suggest, never run. Backups follow the designation: `cache`, `checkout`, `scratch`, `.venv`, `node_modules` are excluded, `keep` is not; `yarn repo-doctor storage --apply-backup-scope` (also `vibes-hooks install`) applies it, since a recreated folder loses the sticky exclusion (asset-record reference).
- **Processes.** Pools and servers a job left running hold memory, not disk; the orphan test and
  the kill are in work-loop [references/processes.md](../work-loop/references/processes.md).
- **A delete the harness refuses** (a permission layer such as Claude Code's auto mode may
  refuse deletes outside the repo, even of designated scratch, and sweeps of `/var/folders`):
  do not work around it. Put the exact command in the report and ticket for the owner.

## Never touched without the owner

- the corpus and anything reached through a symlink (`realpath` first); `.archive/` deletes follow `archive-upkeep` (a proven duplicate, superseded or dead folder, never a sole copy)
- another repo's data (its files are its own; e.g. tecmo's)
- anything undesignated that is not your scratch or a cheap documented cache
- model weights and checkpoints, label ledgers, databases that are the only copy
- an app's live database (Agent-CLI state)

## Survey

A survey is read-only: the one `du` call plus a TSV of `repo, path, unique size, designation,
suggested, rebuild cost, shared by, owner/track, newest file, note`. A cache shared by several
repos gets one row naming them all, never ranked as one repo's cruft. **Leaks first:**
`/private/var/folders/<..>/{T,X,C}` (`$TMPDIR` is `T`) held 108 GB of leaks on 2026-11-11, the
big win; then each repo's `.local/` and its subfolders, `~/.cache`, `~/Library/Caches`, `~/.npm`,
`~/.yarn/berry` (package caches: prune with their own command), the agent-CLI state above
(`~/.claude/projects` retention is `cleanupPeriodDays`, 14 since 2026-11-11), and
`/private/tmp/claude-<uid>/*`. The owner's apps, games and app data (`~/Library/Application
Support`, Claude Desktop's VM image) are not burndown items: "low quality fixes" (owner,
2026-11-11). Note their size in the survey, propose nothing.

## Prior art

tecmo-super-bowl's `docs/storage.md` is the worked example of the table (per-model Hugging Face
readers, Codex, an "If low on disk" column), and its `tools/local-storage` has run directories,
caps, `local:archive` and `local:restore`. Use a repo's tools where it has them; this skill is
the policy that does not depend on them.
