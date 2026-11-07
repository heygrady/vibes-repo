# Local storage

Where data lives in a repo, and the rules that keep what cannot be rebuilt safe.

| Where                                   | What                                      | Rule                                        |
| --------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `.local/cache/<tool-or-source>/`        | re-downloadable or recomputable           | delete any time                             |
| `.local/scratch/<track>/<YYMMDD>-<slug>/` | throwaway session output                | expires; never cited as a source            |
| `.local/data/<dataset>/` + `README.md`  | dev datasets                              | README says how to rebuild it               |
| `.archive/` (symlink)                   | bulk or cold data on another drive        | code fails when the drive is absent         |

Nothing loose at the `.local` root or in the repo tree. Files over 1 MB are not committed.
Three rules keep data that cannot be rebuilt safe:

- **Resolve a link before writing, moving or deleting through it** (`realpath .archive/corpus`):
  links lead into other repos' data, and a delete through one deletes theirs.
- **An unmounted drive is a blocker.** Stop and say so; never write the output onto the
  internal disk instead, where it fills the disk and is lost from the archive.
- **Verify a copy before deleting its source:** same file count and sizes (or hashes) at the
  destination first.
