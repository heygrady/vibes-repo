# Local storage

Where data lives in a repo, and the rules that keep what cannot be rebuilt safe. What each kind of data
gets on this Mac by default: disk-upkeep's [contract](../../disk-upkeep/references/contract.md).

| Where                                   | What                                      | Rule                                        |
| --------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `.local/cache/<tool-or-source>/`        | re-downloadable or recomputable           | deleted by its rebuild cost (`disk-upkeep`) |
| `.local/scratch/<track>/<YYMMDD>-<slug>/` | throwaway session output                | expires; never cited as a source            |
| `.local/data/<dataset>/` + `README.md`  | dev datasets                              | README says how to rebuild it               |
| `.operator/`                            | what the operator drops for agents        | processed, then deleted (below)             |
| `.archive/` (symlink)                   | bulk or cold data; its home is Google Drive (`archive-upkeep` skill) | fetched back by path, or missing until the USB drive is mounted in a repo not switched yet |

Every asset needs a record (`asset.json` or a row in `docs/storage.md`: designation, system of
record, lease; `disk-upkeep`, `local-upkeep`, `archive-upkeep` skills), checked by
`yarn repo-doctor storage`.
Rebuildable folders (`cache`, `checkout`, `scratch`, `.venv`, `node_modules`) stay out of Time
Machine: `yarn repo-doctor storage` warns, `--apply-backup-scope` and `vibes-hooks install` fix
(`disk-upkeep`, asset-record reference).
Nothing loose at the `.local` root or in the repo tree. Files over 1 MB are not committed
(lockfiles and `.yarn/releases` aside): history keeps the bytes even after the file is removed.
`yarn repo-doctor check` (and so `yarn check`, through pkg-doctor) enforces what may be committed
over the tracked files: `commit-size` fails a file over the limit, `devnotes-content` an image,
PDF or binary under `.devnotes/` (below), and `devnotes-layout` warns on a top-level `.devnotes/`
entry outside the work-loop layout. A file the repo means to keep over the limit (a fixture, a
resource) gets a glob in `vibes.json` `committed.exempt`, or the limit moves with
`committed.maxMB`, with the reason in its docs ([vibes-config.md](vibes-config.md)).

Three rules keep data that cannot be rebuilt safe:

- **Resolve a link before writing, moving or deleting through it** (`realpath .archive/corpus`):
  links lead into other repos' data, and a delete through one deletes theirs.
- **An unmounted drive is a blocker.** Stop and say so; never write the output onto the
  internal disk instead, where it fills the disk and is lost from the archive.
- **Verify a copy before deleting its source:** same file count and sizes (or hashes) at the
  destination first.

## Where each kind of file goes

`.devnotes/` is prose: markdown, plus small text receipts a report or project cites (JSON, JSONL,
CSV, a log excerpt; under 1 MB each). **No images, PDFs, binaries, caches or datasets there**,
even when a note is about them.

| Kind                                                     | Goes to                                                   |
| -------------------------------------------------------- | --------------------------------------------------------- |
| A screenshot or file the operator made to show an agent  | `.operator/`, then processed out (below)                  |
| An image a doc needs (a diagram, an emulator screen)     | the owning package's `docs/images/` (or repo `docs/images/`), under 1 MB |
| Source scans, page crops, PDFs, model outputs            | `.archive/` (or `.local/data/` while being built)         |
| A dataset or a run's output                              | `.local/data/<dataset>/` or `.archive/`, with a README    |
| Throwaway output, a draft, a debugging dump              | `.local/scratch/<track>/<YYMMDD>-<slug>/`                 |
| A receipt a report cites                                 | `.devnotes/reports/proofs/` (small text)                  |
| A tool's input file (prompt, schema, fixture)            | the tool's own folder, never `.devnotes/`                 |

## The operator's folder

`.operator/` at the repo root is where the operator (the person running the sessions) drops
files for agents: screenshots, pasted notes, an exported sheet, a sketch. Agents may write there
too, for a file meant for the operator to look at. It is gitignored except its `README.md`
(`/.operator/*` and `!/.operator/README.md` in `.gitignore`), so the folder exists in every clone.
It is a mailbox, not storage: nothing in it is a record, and nothing cites it.

- **Finding a file.** The operator mentions it ("see `.operator/standings.png`"), or the agent
  glances at `ls .operator/` at the start of the work loop. A file not under `done/` is new.
- **Processing it.** An agent that uses a file lands what matters where it belongs: a ticket
  (open or parked), a doc, the log, or the archive for a source file worth keeping (a durable
  image goes to `docs/images/`, per the table above). Then it deletes the file, or, when the
  operator may still want it, moves it to `.operator/done/<YYMMDD>-<name>` (the day it was
  processed). The ticket or log line says which file it was and where its content went.
- **Clearing.** Any agent, at that same glance, deletes `done/` files older than 14 days. A new
  file older than 30 days that nobody has processed gets a log line asking the operator about
  it; it is never deleted unprocessed.
- **Never** move an operator's file into `.devnotes/`, and never commit one.
