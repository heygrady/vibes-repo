# Running repo-doctor

`repo-doctor <command> [options]` (`yarn repo-doctor` in the repo). Works on the repo it runs in
(the current directory; yarn runs bins from the repo root). `--help` lists the commands,
`<command> --help` the options, `--version` prints the package version (cli-feature skill).

| Command | What it does |
| ------- | ------------ |
| `repo-doctor check` | the repo layer's findings alone ([check.md](check.md)): strict, with no `off` entries or baseline (those are `pkg-doctor check`'s, which runs the same rules); exit 1 on errors |
| `repo-doctor link <path> [--to <workspace>] [--no-sync]` | link a package from another repo: a `portal:` (TS) or an editable uv path source (Python) ([links.md](links.md)) |
| `repo-doctor pin <name> [--tag <folder>@<version>] [--backend git\|index] [--index <name>] [--index-url <url>] [--no-sync]` | switch it to the portable form; a Python package pins with its set from the same host, at one tag, or says why not; `unlink` is the same command ([links.md](links.md)) |
| `repo-doctor pin --latest [<name>] [--no-sync]` | re-pin to the host checkout's newest tag: the named package, or every pinned one that is behind (both languages, the standard's tools included; a Python one with its set), as one change with one install per language; read locally, no network; a range stays a caret (`^<version>`) |
| `repo-doctor links [--json]` | the dependencies on other repos' packages, linked and pinned; a pinned link behind its host checkout's newest tag ends `behind: <tag>` (Python by tag, TS by its range's version; the standard's own tools appear only when behind) |
| `repo-doctor rename <folder> [--to <name>] [--no-sync]` | give a TS workspace its published name, `@<owner>/<repo>-<folder>`, everywhere in the repo ([links.md](links.md)) |
| `repo-doctor gh [--repo <owner/name>] [--json]` | read-only table of the repo's GitHub side, each row ok or the fix to propose; exit 1 when something is off; `gh secrets` and `gh protect` ([gh.md](gh.md)) |
| `repo-doctor registry [--apply]` | the machine's registry config: `~/.yarnrc.yml` and `~/.npmrc` from one policy; dry run unless `--apply` ([registry.md](registry.md)) |
| `repo-doctor storage [--json] [--doc <file>]` | read-only: assets under `.local/` and `.archive/` against `asset.json` and the tracked table; exit 1 when any is off policy ([storage.md](storage.md)) |
| `repo-doctor new-repo <path> --name <name> [--keep <kinds>\|none] [--remote <url>] [--template <repo>] [--dry-run]` | a new repo from the template ([new-repo.md](new-repo.md)) |

All but `check` and `registry` moved from pkg-doctor (ticket 261108-standards-repo-doctor-split);
`pkg-doctor <command>` is an alias for one release: one `moved: yarn repo-doctor <command>` line
on stderr, then the command in-process, with its exit code. `pkg-doctor check` is not an alias:
it is the umbrella over both layers.

`link`, `pin` and `rename` run the install after (`yarn`; `uv lock`, `uv sync --inexact`), and
relink `.agents/skills` when a skills package was among them (pkg-doctor's `skills`);
`--no-sync` prints the commands instead.

- **stdout:** the result: what changed, the links, the gh table, what `new-repo` made.
  **stderr:** usage and failure messages, `repo-doctor: <why>`, and the commands an install runs.
- **Exit codes:** 0 done (`registry` always, dry run or not), 1 failure: `check` found errors,
  `storage` found an asset off policy, `link`, `pin` or `rename` refused (nothing changed; why on
  stderr) or its install failed, `gh` found something off, `new-repo` refused (a folder not empty
  or inside the template, a bad name, no template); 2 usage: no command, an unknown command or
  flag, a missing or extra argument, `pin` without a name (or `--latest` with `--tag`),
  `new-repo` without a path and `--name` or with an unknown `--keep` kind.

Tests: `tests/cli.test.ts` (in-process: help, version, usage errors); each command's own tests
sit with its domain (`tests/check.test.ts`, `tests/rules/`, `tests/deps/`, `tests/links/`,
`tests/gh/`, `tests/new-repo/`, `tests/registry/`, `tests/storage/`).
