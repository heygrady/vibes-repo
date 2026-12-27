---
name: archive-upkeep
description: The archive ceremony - the archive drive as the home of official copies of datasets (moving toward Hugging Face), cold storage and anything of value, with old bloat to clean up; the .archive/AGENTS.md that declares each top-level folder's policy; tagging an untagged archive folder (a low-low agent's procedure), the doctor decision per asset (a mid-low agent's procedure), publishing models and label datasets to private HF repos, migrating checkouts in, and cleaning up. Use when archiving a folder, publishing a model or dataset to Hugging Face, when the storage doctor flags something under .archive, before deleting archive data, or when asked to "clean the archive", "tag", "publish" or "migrate" an asset.
---

# Archive upkeep

The owner's policy (2026-11-08, in `disk-upkeep/references/asset-record.md`): the archive holds
**official copies of datasets (moving toward HF), cold storage, and anything of value, with some
old bloat**. "Feel free to clean up. We lacked clear policy previously." It is slow (USB), so
nothing is worked on there: a job checks a copy out to `.local/` (`local-upkeep`) or to a sync
host. The archive is opt-in: a repo has one when it keeps the `.archive` link (`vibes.json`
`archive`; toolchain `references/storage.md`).

Read `disk-upkeep` first (designations, never-touched list, the burndown); the record format,
leases and the tagging and doctor procedures are in its
[asset-record reference](../disk-upkeep/references/asset-record.md). This skill is what is
specific to the archive. The one ceremony skill per tier keeps the facts apart: what a folder may
hold and when it goes differs, while the record, lease and doctor procedure are shared.
Format, manifest and how a dataset is read or published: [vibes-store](../vibes-store/SKILL.md).

**The archive is now on Google Drive** ([ADR 0006](../../docs/decisions/0006-drive-is-the-home-everything-else-is-a-budgeted-cache.md)).
The owner, 2026-12-25: "let's get these projects off of the archive usb drive so I can unplug it ... Google
Drive is really the one we should use." So `.archive` means one of two things, and `ls -l .archive` tells you:

- **Switched** (`.archive` leads to `.local/archive`): the record is `My Drive/projects/<repo>/<path>` and the
  folder is a cache of it with a budget. Code keeps reading `.archive/<path>`; fetch what is missing with
  `python -m vibes_store.cache fetch <path>` (`--until <day>` keeps it here that long), and archive a new folder with `... cache file <path>`, which
  uploads, checks md5 and never overwrites (vibes-store `docs/cache.md`). What a program writes into it is filed
  by the nightly run (`... cache file --unfiled`) and is a sole copy until then. A file rewritten after filing
  stays local and is never filed over the old one: a program that rewrites in place writes to `.local`.
- **Not switched yet** (`.archive` leads to `/Volumes/Archive`): the rules below hold as written, and new
  products still go to Drive, not here. The USB copy stays as a cold copy after the switch; nothing on it is
  deleted to make the move.

## Rules of the archive

- **The drive can be absent.** Unmounted is a blocker, never a reason to write elsewhere. The
  storage doctor skips the archive when it is not mounted.
- **Symlinks are others' data** (`realpath` first): read-only for us, listed in the table as
  `keep`, record `external:<repo>` (e.g. `.archive/corpus` leads into `example-legacy`'s cache).
- **Official means a record.** An archive folder is `keep` with `record: archive:<its path>`,
  `hf:<repo>@<rev>` when the HF copy is official and verified, or `this` while it is the only
  copy. It has a sha manifest or file count and size; "verified" means a date against that.
- **Cold, not working.** Anything read in a loop moves to HF or is checked out.
- **Top level only, plus rows.** The doctor lists the archive's top level; a family folder
  (`ocr/`, `models/`) gets `/*` rows in the tracked table when its children differ.

A survey starts by reading the drive's own `AGENTS.md` (`/Volumes/Archive/AGENTS.md`: each top-level
folder's owner, designation and retention) and reports any folder missing from it.

## The ceremony

1. **Migrate in** (a local or sync-host asset becomes official here): copy, write the manifest
   (`find . -type f | sort | xargs shasum` or counts and sizes), verify against the source,
   write the archive folder's `asset.json` (`keep`, `record: archive:<path>`, `verified`,
   `purpose`, `owner`), repoint every reader through the repo's archive-path helper (find readers
   by content and by the folder's last segment), run the repo's check, then the local copy is a
   checkout: its lease ends and `local-upkeep` expires it.
2. **Publish** (a model or a label dataset to HF): the `hf` CLI, a private repo per
   model or dataset, versions as tags, stored login only. Upload, then verify by listing the
   repo files and comparing sizes (or `hf download` to a temp dir and compare hashes). Record
   `hf:<repo>@<rev>` and `verified` on the archive folder. Vector products and bulk caches do
   not go to HF (archive only). The archive copy stays until the owner retires it: it is the
   record's second copy.
3. **Clean up** (old bloat): a folder with no reader, superseded by a verified newer one, or
   a duplicate. Prove it by content (grep readers, compare with the successor), log the row in a
   burndown, then delete. Pre-policy folders get tagged first; the doctor decides.
4. **Run the doctor** (`yarn repo-doctor storage`) after any change here.

The repo keeps `.archive/AGENTS.md` (from the tracked `docs/storage.md`; `.archive` is
gitignored): one line per top-level folder with its designation and policy, noting that symlinks
are read-only and not ours.

## Tagging (low-low agent, one asset)

Follow the reference procedure with archive defaults: a folder already on the archive whose
proposed tier is archive or HF is `keep` with `record: archive:<path>` (HF ones add the intended
repo in `purpose`, and `record` stays `archive:` until published); a delete candidate keeps the
`archive` designation with the proposed retention as the question, not a lease. `verified` only when
a sha manifest exists in the folder or the catalogue says it was checked. Never open `*.sqlite`.

## Doctor (mid-low agent, one asset)

- **publish** when it is a model or label dataset not yet on HF: Publish above. Weights another
  repo owns are a proposal in its notes, not an edit to its files (e.g. `example-legacy`'s).
- **delete** when it is a duplicate, a superseded stage, a backup with a newer verified one, or
  a dead experiment with no reader. Name the evidence in the log. Pre-policy bloat is fair game
  once proven; a sole copy of anything paid for (labels, model outputs) is **never** deleted.
- **keep** when it is official and read: write its record, done.
- **migrate** when a checkout elsewhere is the only copy: Migrate in, then tag.
- **ask** when the policy does not decide: one line on the owning track's Now, next asset.

Delete only with the drive mounted and the asset listed, one folder per call, logging the
logical bytes freed. A harness that refuses an archive delete is not worked around: put the
exact command in the report.
