# Python CLIs: cyclopts

cyclopts `>=5.3,<6`. Commands are plain functions with typed parameters; the types are the
parser. It brings rich (help and error panels), attrs and docstring-parser.

## Why cyclopts

Measured 2026-11-06 with the same command (`new <kind> <dir> -d --dry-run --count`) in each:

| Case                       | cyclopts 5.3                  | Click 8.5                 | Typer 0.28                 |
| -------------------------- | ----------------------------- | ------------------------- | -------------------------- |
| unknown flag, bad value, missing value, extra argument | exit 2, message | exit 2, message | exit 2, message |
| `--version`                | built in, from the metadata   | `@version_option`         | a callback you write       |
| lazy commands              | `app.command("pkg.mod:func")` | a custom `LazyGroup`      | no                         |
| options from type hints    | yes                           | no (decorators)           | yes                        |
| run (`new py x`)           | 44 ms                         | 28 ms                     | 38 ms                      |

Bare Python is 11 ms and argparse 16 ms; cyclopts' extra 30 ms is rich and attrs, fine for
anything but a per-file hook. argparse would need the routes, lazy loading, version and typed
values written by hand: the convention we would end up maintaining.

## The routes (`src/<module>/cli.py`)

```python
"""The command line: the routes, one module per command (cli-feature skill)."""

from cyclopts import App

import example_cli_py

app = App(name="example-cli-py", help=example_cli_py.__doc__)
app.command(
    "example_cli_py.commands.measure:measure",
    name="measure",
    help="Print the width x height of the text, in monospace cells.",
)


def main() -> None:
    """The `example-cli-py` script: exit codes 0 ok, 1 failure, 2 usage."""
    app()
```

- `[project.scripts] example-cli-py = "example_cli_py.cli:main"`; `uv run example-cli-py`.
- The import string loads the module only when the command runs; `help=` on the route keeps the
  root `--help` complete without importing it.
- `--version` needs nothing: cyclopts reads the installed package's version.
- A sub-group: `db = App(name="db", help=...)`, `db.command("...:migrate", name="migrate")`,
  `app.command(db)`.

## A command (`src/<module>/commands/<name>.py`)

```python
def measure(
    text: str | None = None,
    *,
    file: Annotated[Path | None, Parameter(alias="-f")] = None,
    as_json: Annotated[bool, Parameter(name="--json")] = False,
) -> int:
    """Print the width x height of the text, in monospace cells.

    Parameters
    ----------
    text
        The text (or use --file).
    """
    try:
        found = read_input(text, file)
    except InputError as error:
        return complain(str(error), 1)     # "example-cli-py: cannot read x: ...", exit 1
    if found is None:
        return complain("measure needs text or --file", 2)
    ...
    return 0
```

- Positional parameters are arguments, keyword-only (after `*`) are flags; `snake_case` becomes
  `--kebab-case`. Booleans get `--flag/--no-flag`. `Literal["a", "b"]`, `int`, `Path` validate.
- The docstring is the help: the summary line for the command, `Parameters` for each option.
- **Return the exit code** (an `int`); cyclopts exits with it. Messages to stderr
  (`print(..., file=sys.stderr)`), prefixed with the tool's name. Name a parameter that would
  shadow a module (`json`) something else and set its flag with `Parameter(name="--json")`.

## Tests

```python
@pytest.fixture
def cli(capsys):
    """Run the CLI in-process; return (exit code, stdout, stderr)."""

    def run(*argv: str) -> tuple[int, str, str]:
        try:
            app(list(argv))
            code = 0
        except SystemExit as done:
            code = int(done.code or 0)
        out = capsys.readouterr()
        return code, out.out, out.err

    return run
```

In `tests/conftest.py` (a fixture, not a helper to import: importlib mode). The one run as a
program: `subprocess.run([sys.executable, "-c", "from <module>.cli import main; main()", ...])`.
Usage errors print cyclopts' panel to stderr; assert the exit code and that stdout is empty
rather than the panel's exact text.
