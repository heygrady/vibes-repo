---
title: "File layout checks: flag small files, key partitions and unportable paths"
status: open
track: standards
created: 2026-12-05
updated: 2026-12-05
---

vibes-store gained a file layout policy (`skills/vibes-store/references/file-layout.md`,
2026-12-05). heygrady: "it should be off policy to be leaning on thousands of files ... thousands
of tiny files IS NOT PORTABLE." The policy lists the checks; this ticket builds them. The worked
case is stock-vibes' market cache: about 650,000 Parquet files of about 7 KB each (stock-vibes
`.devnotes/projects/07-synthetic-options/storage-field-study.md`).

Proposed, not built. Waits for heygrady to read the report.

## Where each check lives

- **repo-doctor `storage`** (`packages/repo-doctor/src/storage/check.ts`) already walks `.local`
  and `.archive` with their asset records. It gains a file-layout pass over assets whose
  `asset.json` declares a dataset root (a new field, e.g. `"layout": "dataset"`), so caches of
  someone else's files (model caches, `node_modules`) are never judged.
- **The store library's conformance suite** (`packages/store`, `vibes_store.testing`) checks
  what a store writes: file sizes and counts per version, no empty data files, content digests.
- **code-rules** has no data to look at; it stays out.

## Checks

- [ ] A folder under a dataset root with more than 1,000 files (warn) or 10,000 (fail).
- [ ] A dataset version with more than 100 files, or a median file under 10 MB when it has more
      than 20 files (warn).
- [ ] A Hive-style level (`name=value/`) with more than 1,000 distinct values: a key used as a
      partition (warn).
- [ ] A zero-row Parquet file in a store that records units in a catalog (warn).
- [ ] A path over 200 characters from the store root, or two paths that differ only by case
      (fail: they break Windows and macOS copies).
- [ ] Conformance: a store's pins name content digests where it declares them; compaction of a
      file leaves every unit's content digest unchanged.
- [ ] Fast: counting files, not reading them; Parquet footers only for the zero-row check, on a
      sample when a folder is big.

## Done when

- The checks above run in `repo-doctor storage` and the conformance suite, with tests.
- stock-vibes' cache reports as the field study predicts before its migration and clean after it.
- `file-layout.md`'s Checks section points at the commands instead of this ticket.
