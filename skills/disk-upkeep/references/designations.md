# Designations and caches

This reference owns the asset designation definitions, rebuild costs, retention rules, model and
package cache exceptions, and where designations live for `disk-upkeep`. It exists so every large
folder has one clear classification instead of an ad-hoc delete, and teaches how to classify
assets, measure last use, and record designations.

- **Disk-warning burndown path:** read [SKILL.md](../SKILL.md) when running a burndown or checking
  the free-space floor.
- **Archiving a folder:** read [archiving.md](archiving.md) when moving an old untouched folder to
  the archive and repointing its readers.
- **Asset records (`asset.json`), leases, and the storage doctor:** read
  [asset-record.md](asset-record.md) when tagging, leasing, or checking assets.

## Designations

Every large folder or file (over about 500 MB, or any folder that grows with each run) has one:

| Designation | Meaning | Delete when |
| --- | --- | --- |
| `keep` | cannot be rebuilt, or is in use. Says where and why. | never, without the owner |
| `archive` | cold but worth restoring. Names the drive and folder. | the copy is verified there and every reader is repointed |
| `cache` | rebuildable. Names the command that rebuilds it, and its cost. | cost `free` or `minutes`: any time; otherwise in the owner's burndown order |
| `scratch` | throwaway output of a session or job | the session or job ends, or its expiry date |

- **Rebuild cost** is `free` (the tool refetches on its own), `minutes`, `hours` (a release cache,
  an embedding store), or `network` (a re-download that needs an authorized task, often shared with
  another repo). Something bought by the hour (paid labels, model outputs) is not a cache at all:
  it is `keep`.
- **Retention** is a date or an event ("expires 2026-11-20", "when ticket 261101-x closes",
  "keep while v9 is production"). A `keep` with no reason is a `scratch` that nobody owns.
- **Age is last use.** Measure the newest file's mtime
  (`find <dir> -type f -exec stat -f '%m %N' {} + | sort -n | tail -1`), plus whether code or an
  open ticket names the folder. A folder's own mtime moves when a README is written, and APFS
  updates atime lazily: neither is evidence.
- **The designation follows the reader.** A live model under `scratch/` is `keep`, and the
  burndown row proposes moving it where it belongs.
- **Model and package caches are keep-and-ignore**, never burn-down items:
  `~/.cache/huggingface`, a repo's `HF_HOME`, `~/.cache/uv`, a repo's `.local/cache/uv`, and the
  other package managers' caches. `docs/storage.md` lists each model once, with its readers and
  the repos that share the cache, and a scan skips them. A package cache is pruned with its own
  command ([SKILL.md](../SKILL.md)); a model goes only when it is known dead, with no reader in
  any repo that shares the cache. `hub/blobs` is `huggingface_hub`'s shared-blob store for the
  cached models, not a stray.

## Where the designation lives

An **asset record** (`asset.json` in the folder) or a row of the repo's tracked `docs/storage.md`
(families, fixed spots, folders that code reads whole, symlinks). The format, the lease, and the
tiers are in [asset-record.md](asset-record.md); `yarn repo-doctor storage` checks them
(`yarn pkg-doctor storage` until the repo adds `@heygrady/repo-doctor`). The old first-line
README designation is superseded: write `asset.json` instead.

The owner's storage policy (2026-11-08) sits on top of `disk-upkeep`: read
[local-upkeep](../../local-upkeep/SKILL.md) when managing `.local/` folders, and read
[archive-upkeep](../../archive-upkeep/SKILL.md) when managing `.archive/` folders. Both use the
designations, the never-touched list, and the burndown in [SKILL.md](../SKILL.md), and both take
the record, lease, tagging, and doctor procedures from [asset-record.md](asset-record.md). A
checkout whose record is verified is nuked when its lease ends.
