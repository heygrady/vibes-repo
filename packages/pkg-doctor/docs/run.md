# Running pkg-doctor

Works on the repo it runs in (the current directory; yarn runs bins from the repo root).
`--help` lists the commands, `<command> --help` their options, `--version` prints the package
version (cli-feature skill).

| Command                                  | What it does                                            |
| ---------------------------------------- | ------------------------------------------------------- |
| `pkg-doctor [check] [<dir>...]`          | findings for the repo, or only these folders; no command, or folders in its place, means check |
| `pkg-doctor fix [<dir>...]`              | apply the fixable findings, then list what is left by hand |
| `pkg-doctor new <kind> <dir> -d "..." [--dry-run]` | a new workspace on policy (`create.ts`, `templates/`) |
| `pkg-doctor new --list`                  | the kinds: `ts`, `py`, `ts-cli`, `py-cli`               |

`new` registers what it makes: a Python workspace with uv (member, root dependency, uv source), a
`ts-cli` tool with the root as a `"<name>": "workspace:*"` devDependency so `yarn <bin>` runs it.
`--dry-run` lists the files and registrations and writes nothing.

- **stdout:** the findings, the fix report, or what `new` made. **stderr:** usage and failure
  messages, `pkg-doctor: <why>`.
- **Exit codes:** 0 done (check: no errors), 1 check found errors or `new` failed (the folder
  exists), 2 usage: an unknown command or flag, an extra argument, `new` without a kind and a
  folder or with an unknown kind, a folder that does not exist (`no such folder`, so a typo is
  not reported as "ok").

Tests: `tests/cli.test.ts` (in-process for help, version and usage; spawned in a temp repo for
the commands that work on the current directory).
