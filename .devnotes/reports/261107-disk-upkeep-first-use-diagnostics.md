# disk-upkeep: first use (tecmo-super-bowl burndown, 2026-11-07)

The skill as a draft under test (owner: "refine it rather than obey something that doesn't align
with reality or best practices"). Task: ticket `261107-standards-tecmo-disk-burndown`, run by
tecmo's agent. Outputs: tecmo `docs/storage.md`, `.devnotes/reports/261107-disk-burndown.tsv`.

## What helped

- **"Designation, not delete, is the fix"** framed the job well: the useful output was a table
  of why each folder exists and what to do when low, not a pile of deletes.
- **Measure the known spots, never walk the disk.** A `du -sk` per known folder took minutes.
- **Two homes (README in a run folder, table in `docs/storage.md`)** is the right split; the
  table is the only thing that survives a clone.
- **`uv cache prune` named as safe** let me act on the one clearly safe class without asking.
- **The never-touched list** matched the repo's own stop list.

## What was wrong or missing

1. **`du` per folder over-counts hard links.** The survey listed
   `research/project-50/parking-link-probe-v1` at 1.74 GiB and `unified-player-data-prev-*` at
   0.5 GiB: both are 0 unique bytes (hard links to `models/` and the current database). One
   `du -sk a b c` call over siblings counts each inode once.
2. **Freed space does not show in `df`.** 6 GiB of uv prunes moved `df` by 0: Time Machine
   hourly local snapshots hold freed blocks for ~24 h, and APFS clones (uv's default link mode)
   share blocks with venvs. "Log free space before and after" reads as failure when it is not.
   The skill mentions snapshots only as an owner option.
3. **The tool's own prune beats a hand delete, and the skill does not say so.** Most families
   here had one: `uv cache prune`, `scouting:prediction-store-retention`, the self-pruning
   level-1 cache, `tool_history.ts` (agy, Chrome, Codex), `hf cache delete`. The table's
   "If low on disk" column should name the command.
4. **Codex / agent-CLI state is not a known spot.** `~/.codex` (11 GiB) was the growth the owner
   worried about, and the unbounded part is not the session files the repo already prunes but
   two SQLite thread stores (6.3 GiB) the app keeps open. The skill needs a rule: never edit an
   app's live SQLite; reduce at the source (ephemeral runs) and delete through the app's CLI.
5. **"An undesignated asset is a policy violation, one ticket per item"** is heavy for a first
   pass: 30 undesignated folders would be 30 tickets. One burndown ticket plus a TSV row each
   worked better; per-item tickets only for producers to fix.
6. **Caches are rebuildable by definition, but not equally cheap.** The `cache` row says
   "delete any time". `corpus-build-cache` (hours of release recompute), HF models (network,
   needs an authorized task, shared with another repo) and a hot embedding SQLite (hours of
   Qwen) are caches that must not be deleted casually. A cost column fixes this.
7. **Age: last use, not creation.** "Old (Sept/Oct, untouched)" needs a measure. Folder mtime
   lies (a README write bumps it; the newest file matters), and APFS atime is lazy. Use the
   newest file's mtime, plus "does code or an open ticket name the exact path".
8. **Folders read by code need no README written into them.** A README dropped into a folder
   that a release hashes or globs can change a cache identity (tecmo's
   check-invalidation rule). Put those in the table instead.
9. **Misfiled `keep`s.** `scratch/stat-reading-cross` is tecmo's live stat-reading model. The
   designation should follow the reader, and a `keep` under `scratch/` gets a move proposal.
10. **Session leftovers deletion and the agent's permission layer.** Running the repo's own
    owner-approved Codex prune was refused by Claude Code's auto-mode classifier. Skills should
    expect deletes outside the repo to need the owner, and plan to hand over a command.

## Suggested edits (owner reviews first; skill not edited)

- In **On a disk warning**, step 1, add: "Measure siblings in one `du -sk` call (hard links
  count once). `df` lags: Time Machine local snapshots (`tmutil listlocalsnapshots /`) and APFS
  clones hold freed blocks; report logical bytes freed and the snapshots, not only `df`."
- Replace step 2 with: "List what is over policy in one burndown ticket with a TSV row per item
  (path, unique GiB, designation, action, evidence). Ticket separately only a producer to fix."
- Add to step 3: "Prefer the tool's own prune or retention command over a hand delete."
- In **Designations**, add a column `rebuild cost` (`free`, `minutes`, `hours`, `network`) and
  change `cache`'s "Delete when" to "any time if the cost is free or minutes; otherwise in the
  owner's burndown order".
- Add a designation note: "Age is the newest file's mtime and whether code or an open ticket
  names the exact path; folder mtime and atime are not evidence."
- Under **Where the designation lives**: "Do not write a README into a folder that code reads
  as a whole (globbed or hashed inputs): designate it in the table."
- Add a known spot **agent CLI state**: `~/.codex` (sessions, `state_*.sqlite`,
  `thread_history_*.sqlite`), `~/.gemini/antigravity-cli`, `~/.claude/projects`. Rule: "Never
  edit an app's live database. Reduce at the source (ephemeral runs for single-turn mining) and
  delete through the app's CLI (`codex delete <id>`)."
- Add to **Survey**: `~/.npm`, `~/Library/Caches/deno`, `~/.cache/huggingface` as a shared
  root across repos (name the repos that read it before deleting a model).

## Opinion

Keep it, with changes. The core (designate, two homes, burn down biggest first, never touch the
list) held up. The measurement guidance needs the hard-link and snapshot facts, the cache row
needs a rebuild cost, and agent-CLI state needs its own section.
