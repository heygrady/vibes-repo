# disk-upkeep: first use, v2 (after the owner's rulings, 2026-11-07)

Extends `261107-disk-upkeep-first-use-diagnostics.md` (v1 stands). The owner ruled on the
burn-down list; three findings change the skill suggestions.

## 1. Silence the model and package cache false alarm

Owner: "hugging face and uv are not the issue. we need to document what is used in hugging
face and silence this false alarm." The v1 list ranked `~/.cache/huggingface` first (~7 GiB)
and `~/.cache/uv` second. Every large HF model had a reader in tecmo or football-scans, and the
3.2 GiB `hub/blobs` I called a stray is huggingface_hub's shared-blob store
(`.huggingface-shared-blobs` marker). uv's cache is pruned with `uv cache prune --force` (owner:
"uv is always blocked. use force. this has been done before"; 10 to 1.6 GiB).

Suggested edits:

- Designations, new rule: "Model caches (`~/.cache/huggingface`, a repo `HF_HOME`) and package
  caches (`~/.cache/uv`, `.local/cache/uv`, `~/.npm`) are `keep` and are never burn-down items.
  The storage doc lists each model and its reader once; a scan skips them. Remove a model only
  when it is known dead (no reader in any repo that shares the cache)."
- Session leftovers, replace "**uv cache.** `uv cache prune` is safe." with "**uv cache.**
  `uv cache prune --force` (a uv job nearly always holds the lock; the prune is still safe)."
- Survey: add a `shared by` column, so a shared cache is never ranked as one repo's cruft.

## 2. Check readers by content, not by name, before an archive

The v1 list proposed archiving `research/project-50/claim-heal-v1` because only an Astro status
page named it. In fact the current span dataset builder reads its `ledgers/` (paid labels)
through `local_path("research", "project-50", "claim-heal-v1")`, and today's build-14 manifest
names them. A grep for the literal path missed the segmented form. Same for
`span-dataset-v310/build-13-v1` (the production dataset). Both stayed; the other five went.

Suggested edit, step 3: "Before archiving, grep for the folder's last segment (not only the
full path) and read the newest build or release manifests for it; a folder a current manifest
names is `keep`."

## 3. Archives need the consumer repoint, and the repo's guards help

Archiving five folders meant repointing about 30 consumers (Python constants to
`archive_path()`, an Astro scan root via `ARCHIVE_LINK`, pod job specs to Archive-rooted
uploads, model cards). tecmo's `local_roots_guard_test.ts` caught the literals I missed. The
skill says "verify the copy"; it does not say "repoint every reader and run the path guards",
which is most of the work.

Suggested edit, Designations, `archive` row: "Delete when: after the copy is verified there and
every reader is repointed (the repo's path guards pass)."

## Also seen

- The Claude Code auto-mode classifier refused two deletes of designated scratch (the repo's
  own Codex prune, and ~200 KB of October logs). Plan a hand-off command for the owner.
- Codex SQLite thread stores are not a disk problem to the owner ("those databases can stay");
  the source fix is ephemeral mining threads (rig-core) and deleting finished threads (tecmo TS).
