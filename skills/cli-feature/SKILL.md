---
name: cli-feature
description: Command-line tools in vibes-style repos, TypeScript (gunshi) and Python (cyclopts) - make a CLI tool package (pkg-doctor new ts-cli or py-cli), add or change a command, flags and arguments, help text, --version from the manifest, stdout for results and stderr for messages, --json for programs, exit codes (0 ok, 1 failure, 2 usage), tests that drive the command, docs/run.md. Use when adding a command or flag to any CLI, making a new CLI tool, a bin or [project.scripts] entry, or when a CLI parses flags wrong, prints to the wrong stream or exits with the wrong code.
---

# CLI features

A CLI is a program people and agents run without reading its code, so it has to behave like one:
`--help` and `--version` work, a typo in a flag is an error and not a silent no-op, results go
where a pipe expects them, and the exit code says what happened. A framework gives all of that
for free; the conventions below make every CLI in every repo feel the same.

## The frameworks

| Language   | Framework                                       | Why                                                   |
| ---------- | ----------------------------------------------- | ----------------------------------------------------- |
| TypeScript | [gunshi](https://github.com/kazupon/gunshi)     | No dependencies; lazy commands from a route table; strict flags; typed args |
| Python     | [cyclopts](https://github.com/BrianPugh/cyclopts) | Commands from typed functions; lazy `"module:func"` routes; exit 2 on usage errors |

Chosen 2026-11-06 against the owner's ask: "modern and light and easy and try not to have it eat
the world. Modular and respecting node module layout ... configure the routes and keep the features
self contained", and for Python "flags work as expected without bugs and version and help exist".
citty, the first candidate, accepts unknown flags, a missing value and extra arguments silently,
exits 1 on usage errors and calls `process.exit` (no in-process tests). Click and Typer were
weighed for Python: Click needs a custom group for lazy commands and decorators instead of types;
Typer needs a callback for `--version`. Details: [references/typescript.md](references/typescript.md),
[references/python.md](references/python.md).

**Exception: a stdlib-only library.** A package whose contract is "standard library only" keeps
its command on `argparse`, run as `python -m <module>.<command>`, and still follows every rule
here: exit codes 0 and 2, `--json`, results to stdout. It gets no `[project.scripts]` entry
unless it takes cyclopts as a dependency.

## The shape

```text
tools/report/                         (or apps/, or a package with a bin)
  src/cli.ts                          the bin: the route table and main(argv), nothing else
  src/commands/<name>.ts              one module per command: its args and run(), thin
  src/<domain>.ts                     what the commands do, in the domain's words
  tests/cli.test.ts                   help, version, usage errors; one run as a program
  tests/commands/<name>.test.ts       one file per command
  docs/run.md                         commands, streams, exit codes (test-doctor skill)

tools/report/                         Python
  src/report/cli.py                   the routes: app.command("report.commands.x:x", name="x", help=...)
  src/report/commands/<name>.py       one function per command, typed parameters
  tests/conftest.py                   the cli fixture; tests/test_cli.py; tests/commands/test_<name>.py
```

- **Routes in one place, features self-contained.** The entry lists the commands and loads each
  module only when it runs, so startup stays fast as commands grow (`vibes-hooks` got faster
  moving to it). A command module never imports another command; what two share is a domain
  module (or a small shared-args module beside them).
- **The entry has a main guard** (`import.meta.main`, `if __name__ == "__main__"`), so loading it
  runs nothing. code-rules' `main-guard` warning flags a `bin` file or `[project.scripts]` module
  without one.
- **Nothing imports the TS bin.** When other code needs `main` (another package's aliases), it
  lives in `src/main.ts`, the index exports it, and `src/cli.ts` only runs it under the guard.
  A bin the index re-exports is moved by the build into a shared chunk, guard and all, and the
  published bin prints nothing and exits 0 (repo-doctor 0.11.0; pkg-doctor's `bin-entry` error).
- **Commands are thin.** Parse, call the domain, print. The logic lives in modules the tests
  and other code can use without a command line.

## The contract

- **`--help`** on the tool and on every command, from the framework, with a one-line
  description per command in the routes and one per option in the command.
- **`--version`** prints the package version, read from the manifest (`package.json` imported as
  JSON; the installed metadata in Python). Nobody types a version into the code.
- **stdout is for results, stderr for everything else.** A message is one line, prefixed with
  the tool's name: `report: cannot read notes.txt: ENOENT`. No stack traces for expected
  failures.
- **`--json` when a program reads the output** (another tool, an agent, a test): the same result
  as one JSON document on stdout, nothing else printed.
- **Exit codes:** `0` done, `1` failure (the work could not be done, or found errors: a check
  with errors exits 1), `2` usage (unknown command or flag, a bad or missing value, an extra
  argument). The framework produces 2 for what it catches; a command that finds a usage problem
  itself says why on stderr and exits 2.
- **Quiet by default.** A run that worked prints its result and nothing more: no banners,
  progress or "done!". Detail goes behind `--verbose` or into a log file.
- **Graceful.** A missing file, an absent drive or a down server is a one-line message and exit
  1, not a traceback. A traceback means a bug.
- **Environment-sensitive commands say what they do everywhere** (explicit no-op, below).
- **Flags are kebab-case** (`--dry-run`), booleans negate as `--no-<flag>` only when the default
  is on, short aliases only for the common ones (`-d`, `-f`, `-t`).

## Explicit no-op

A command whose effect depends on where it runs (trains, books the GPU, places a cloud pod,
labels with a hosted model, writes the archive) declares, for each environment class (`local`,
`worker`, `cloud`, `ci`, `app`, `agent`; toolchain `references/vibes-config.md`), one of `run`,
`queue:<class>` (hand off), `read` (published outputs only) or `no-op: <reason>`. **A class with
no entry is a refusal with a message, never a silent skip and never a silent run**: that is how
an accident in CI or a deployed app is prevented. The command takes `--env <class[:name]>`;
without it detection is conservative (`VIBES_ENV`, then Slurm, RunPod, CI or app-host
variables, then a declared host name, else `local`). Use the helper, never a hand-rolled check:
`guard(command, plan, { env, config })` from `@heygrady/vibes-config`, or
`guard(command, plan, env=..., config=find_vibes_config())` from the Python `vibes_config`; a
no-op exits 0 and a refusal exits 1, each with its line on stderr. Detection and the edge cases:
vibes-repo `packages/vibes-config/docs/no-op.md`. Commands that work the same everywhere (a
parser, a report) declare nothing.

## Make a CLI tool package

1. `yarn pkg-doctor new ts-cli tools/<name> -d "what it does"` (or `py-cli`). It writes the
   entry, one `hello` command, a domain module, tests, README and `docs/run.md`, registers a
   Python tool with uv and a TS tool's bin with the root (`"<name>": "workspace:*"` in
   devDependencies: Yarn only runs the bins of the root's own dependencies). `--dry-run` lists
   the files first; `new --list` shows every kind.
2. `yarn` or `uv sync`; `yarn <name> --help` or `uv run <name> --help` works at once.
3. Replace `hello` with the real commands (below), add the ownership-map row (`package-create`).
4. Filled-in examples of both: vibes-repo-example's `tools/example-cli-ts` and `tools/example-cli-py`.

## Add a command

1. **Write the module.** TS: `src/commands/<name>.ts` exporting `default define({ args, run })`.
   Python: `src/<module>/commands/<name>.py` with one function whose typed parameters are the
   arguments (keyword-only ones are flags) and whose docstring documents them.
2. **Add the route** in the entry: TS `lazy(async () => (await import("./commands/<name>.ts")).default, { name, description })`;
   Python `app.command("<module>.commands.<name>:<name>", name="<name>", help="...")`.
3. **Test it** through the command line (below), and **document it** in `docs/run.md`.
4. A sub-group (`tool db migrate`) is a nested route table: gunshi `subCommands` on the
   command, a cyclopts sub-`App`. Reach for it only once a group has several commands.

## Args and flags

- Positionals for the one or two things the command is about (`<kind> <dir>`), flags for
  everything else. Optional positional: `required: false` (TS), a default (Python). Variadic:
  `multiple: true` (TS), `*paths: str` or a `list[str]` (Python).
- Give each its type and let the framework validate it: `type: "number"` or `"enum"` with
  `choices` (TS), `int`, `Path`, `Literal[...]` (Python). Hand-parsing `argv` is what produced
  the pkg-doctor bug where every flag took a value.
- Defaults live in the definition, so `--help` shows them.

## Tests

The CLI's public surface is the command (test-doctor skill, "Tools, apps, and packages with a
CLI"): tests drive it and check the exit code and what it printed.

- **In-process for most:** TS calls `main(argv)` with `console.log`/`console.error` spied;
  Python uses the `cli` fixture (`app(argv)`, catch `SystemExit`, `capsys`). Fast, no spawn.
- **One run as a program** per tool (spawn the bin or the script entry) proves the wiring.
- **Always:** `--help` exits 0 and lists the commands, `--version` is the manifest's, an unknown
  flag and an extra argument exit 2 with a stderr message and nothing on stdout, each failure
  path exits 1 with its one line.
- A command that works on "the repo it runs in" is tested by spawning it with `cwd` set to a
  temp repo, or by taking the root as an argument; tests never `chdir`.

## Docs

`docs/run.md` (test-doctor skill): the commands and their options, what goes to stdout, the exit
codes, any env roots and files it writes. The README shows two or three example runs and links
it.

## Good to know

- The TS entry is the same in every tool; copy it from `pkg-doctor new ts-cli`, do not
  reinvent it. It is about 50 lines because gunshi leaves three things to the caller: exit codes,
  errors on stderr, and refusing extra positionals ([references/typescript.md](references/typescript.md)).
- Startup matters for anything a hook or a loop runs: keep heavy imports inside the command
  that needs them, never at the top of the entry.
- A repo's own tool scripts (`uv run python tools/x/run.py`) can stay scripts until they need a
  second command or a flag; then they get this shape.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
