# Running pkg-doctor

Works on the repo it runs in (the current directory; yarn runs bins from the repo root).
`--help` lists the commands, `<command> --help` their options, `--version` prints the package
version (cli-feature skill).

| Command                                  | What it does                                            |
| ---------------------------------------- | ------------------------------------------------------- |
| `pkg-doctor [check] [<dir>...]`          | findings for the repo, or only these folders; no command, or folders in its place, means check |
| `pkg-doctor fix [<dir>...] [--rule <rule>...] [--all] [--dry-run] [--no-sync]` | apply what the shown errors need (`--rule`: those rules; `--all`: the fixable warnings too), run `uv lock` after a uv registration, then list what is left by hand |
| `pkg-doctor baseline [--init [--ticket <id>] [--force]]` | tighten the legacy baseline, or record it ([loose-mode.md](loose-mode.md)) |
| `pkg-doctor new <kind> <dir> -d "..." [--dry-run]` | a new workspace on policy (`create.ts`, `templates/`) |
| `pkg-doctor new --list`                  | the kinds: `ts`, `py`, `ts-cli`, `py-cli`, `py-model-package` |
| `pkg-doctor link <path> [--to <workspace>] [--no-sync]` | link a package from another repo: a `portal:` (TS) or an editable uv path source (Python) ([links.md](links.md)) |
| `pkg-doctor pin <name> [--tag <folder>@<version>] [--backend git\|index] [--index <name>] [--index-url <url>] [--no-sync]` | switch it to the portable form; `unlink` is the same command ([links.md](links.md)) |
| `pkg-doctor pin --latest [<name>] [--no-sync]` | re-pin to the host checkout's newest tag: the named package, or every pinned one that is behind (both languages, the standard's tools included), as one change with one install per language; read locally, no network; a range stays a caret (`^<version>`) |
| `pkg-doctor links [--json]`              | the dependencies on other repos' packages, linked and pinned; a pinned link behind its host checkout's newest tag ends `behind: <tag>` (Python by tag, TS by its range's version; the standard's own tools appear only when behind) |
| `pkg-doctor skills [--add <name>] [--drop <name>] [--package <name>] [--dry-run]` | link a skills package's core skills (and `--add` optional ones) into `.agents/skills` relatively; repairs absolute and checkout links; also runs after `pin`, `link` and `pin --latest` of a skills package; `links` says when it has work ([skills.md](skills.md)) |
| `pkg-doctor rename <folder> [--to <name>] [--no-sync]` | give a TS workspace its published name, `@<owner>/<repo>-<folder>`, everywhere in the repo ([links.md](links.md)) |
| `pkg-doctor gh [--repo <owner/name>] [--json]` | read-only table of the repo's GitHub side, each row ok or the fix to propose; exit 1 when something is off ([gh.md](gh.md)) |
| `pkg-doctor storage [--json] [--doc <file>]` | read-only: assets under `.local/` and `.archive/` against `asset.json` and the tracked table; exit 1 when any is off policy ([storage.md](storage.md)) |
| `pkg-doctor new-repo <path> --name <name> [--keep <kinds>] [--remote <url>] [--template <repo>] [--dry-run]` | a new repo from the template ([new-repo.md](new-repo.md)) |

`--config <file>` on `check`, `fix` and `baseline` reads `pkg-doctor.json` from there, with the
baseline beside it, so a repo can be measured without writing into it.

A bare `fix` applies only the fixable **errors** the check shows (never a baselined or `off`
finding): what the red needs. A fixable warning (`tests-layout`, which moves test files across
whole workspaces) says `(fixable: pkg-doctor fix --rule <rule>)`; `--all` takes every fixable
finding. `--dry-run` lists what it would fix and writes nothing. A uv registration is followed
by `uv lock` so the lock is never stale (`--no-sync` prints it instead).

`fix --rule <rule>` (repeatable) fixes only those rules, so a legacy repo can take one fix at a
time: `--rule uv-member` registers Python workspaces and moves no tests. uv registration is one
fix, so any `uv-*` rule selects all three parts. A rule name not in the README's table is a usage
error.

Registering a Python workspace writes the root `pyproject.toml`. A virtual root (a
`[tool.uv.workspace]` and no `[project]`) stays virtual: it gets the member and its source, and
no `[project]`, since `uv sync` installs every member there and a `[project]` would make it sync
only those listed (and refuse members' extras). A root with no workspace yet gets a whole `[project]` at the top (name from the root `package.json`, scope dropped,
else the folder; `version = "0.0.0"`; `requires-python` from `.python-version`), and a nameless
`[project]` gets the name: uv refuses a `[project]` without one (`uv lock`: "`project.name` field
is not set").

`new` registers what it makes: a Python workspace with uv (member and uv source, plus a root dependency when the root has a `[project]`), a
`ts-cli` tool with the root as a `"<name>": "workspace:*"` devDependency so `yarn <bin>` runs it.
`--dry-run` lists the files and registrations and writes nothing.

- **stdout:** the findings, the fix report, or what `new` made. **stderr:** usage and failure
  messages, `pkg-doctor: <why>`.
- **Exit codes:** 0 done (check: no errors), 1 check found errors, `link`, `pin` or `rename` refused (nothing changed; why on stderr) or its install failed, `new` failed (the folder
  exists), `new-repo` refused (a folder not empty or inside the template, a bad name, no template) or `baseline` could not write (one exists without `--force`, or none to tighten), 2 usage: an unknown command, flag or `--rule`, `new-repo` without a path and `--name` or with an unknown
  `--keep` kind, an extra argument, `new` without a kind and a
  folder or with an unknown kind, a folder or a `--config` that does not exist (`no such folder`, `no such config`, so a typo is
  not reported as "ok").

Tests: `tests/cli.test.ts` (in-process for help, version and usage; spawned in a temp repo for
the commands that work on the current directory).
