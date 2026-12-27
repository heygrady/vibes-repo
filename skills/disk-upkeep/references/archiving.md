# Archiving a folder

This reference owns the procedure for archiving an old untouched folder in `disk-upkeep`. It
exists because most of the work in archiving is finding and repointing every reader before
deleting the source, and teaches the 4-step archiving sequence.

- **Disk-warning burndown path:** read [SKILL.md](../SKILL.md) when running a burndown.
- **Designations and where they live:** read [designations.md](designations.md) when classifying a
  folder before archiving.
- **Where files go and how copies are verified:** read
  [toolchain storage](../../toolchain/references/storage.md) when copying and verifying files.

## Procedure

Archive is rare: archive only what has a real recovery or read scenario; delete what nothing will
ever read or restore. Most of the work is finding the readers:

1. **Find every reader by content, not by full path.** Code builds paths from segments
   (`local_path("research", "project-50", "claim-heal-v1")`), so grep for the folder's last
   segment too, and read the newest build and release manifests. A folder a current manifest names
   is `keep` (e.g. `example-legacy`'s span builder read the paid ledgers of a folder only a status page seemed
   to cite).
2. **Copy and verify** ([toolchain storage](../../toolchain/references/storage.md)).
3. **Repoint every reader** to the archive through the repo's archive-path helper: code constants,
   app scan roots, job specs, model cards. Run the repo's path guards and its check.
4. **Then delete the source.** Size the repoint in the burndown row; it is often bigger than the
   copy.
