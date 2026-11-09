import { fileIn, type PlannedFile, pyproject, readme, type TemplateContext } from "./context.ts";

/** The cyclopts range the CLI templates start from (cli-feature skill). */
export const CYCLOPTS = "cyclopts>=5.3,<6";

function cli(ctx: TemplateContext): string {
  return `"""The command line: the routes, one module per command (cli-feature skill)."""

from cyclopts import App

import ${ctx.module}

app = App(name="${ctx.leaf}", help=${ctx.module}.__doc__)
app.command("${ctx.module}.commands.hello:hello", name="hello", help="Print a greeting.")


def main() -> None:
    """The \`${ctx.leaf}\` script: exit codes 0 ok, 1 failure, 2 usage."""
    app()


if __name__ == "__main__":
    main()
`;
}

function command(ctx: TemplateContext): string {
  return `import json
from typing import Annotated

from cyclopts import Parameter

from ${ctx.module}.greet import greet


def hello(name: str = "world", *, as_json: Annotated[bool, Parameter(name="--json")] = False):
    """Print a greeting.

    Parameters
    ----------
    name
        Who to greet.
    as_json
        Print JSON, for programs.
    """
    greeting = greet(name)
    print(json.dumps({"greeting": greeting}) if as_json else greeting)
`;
}

function conftest(ctx: TemplateContext): string {
  return `import pytest

from ${ctx.module}.cli import app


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
`;
}

function test(ctx: TemplateContext): string {
  return `import json
from importlib.metadata import version


def test_help_lists_the_commands(cli):
    code, out, _ = cli("--help")
    assert code == 0
    assert "hello" in out


def test_version_is_the_package_version(cli):
    assert cli("--version") == (0, f"{version('${ctx.name}')}\\n", "")


def test_unknown_flag_is_a_usage_error_on_stderr(cli):
    code, out, err = cli("hello", "--bogus")
    assert code == 2
    assert out == ""
    assert "--bogus" in err


def test_greets_on_stdout_or_as_json(cli):
    assert cli("hello", "ada")[:2] == (0, "hello, ada\\n")
    assert json.loads(cli("hello", "--json")[1]) == {"greeting": "hello, world"}
`;
}

/** A Python CLI tool: a \`[project.scripts]\` entry, cyclopts, one command module, tests. */
export function pyCli(ctx: TemplateContext): PlannedFile[] {
  const m = ctx.module;
  const scripts = `\n[project.scripts]\n${ctx.leaf} = "${m}.cli:main"\n`;
  const run = `# Running ${ctx.leaf}\n\n\`uv run ${ctx.leaf} <command> [options]\`. \`--help\` lists the commands, \`<command> --help\` the\noptions, \`--version\` prints the package version.\n\n- \`hello [name] [--json]\`: prints a greeting on stdout, or \`{"greeting": ...}\`.\n\nResults go to stdout, messages to stderr. Exit codes: 0 ok, 1 failure, 2 usage (an unknown\ncommand or flag, a bad or missing value).\n`;
  return [
    fileIn(ctx, "pyproject.toml", pyproject(ctx, [CYCLOPTS], scripts)),
    fileIn(ctx, `src/${m}/__init__.py`, `"""${ctx.description}"""\n`),
    fileIn(ctx, `src/${m}/cli.py`, cli(ctx)),
    fileIn(ctx, `src/${m}/commands/__init__.py`, `"""One module per command."""\n`),
    fileIn(ctx, `src/${m}/commands/hello.py`, command(ctx)),
    fileIn(
      ctx,
      `src/${m}/greet.py`,
      `def greet(name: str) -> str:\n    """The greeting for a name."""\n    return f"hello, {name}"\n`,
    ),
    fileIn(ctx, "tests/conftest.py", conftest(ctx)),
    fileIn(ctx, "tests/test_cli.py", test(ctx)),
    fileIn(
      ctx,
      "README.md",
      readme(
        ctx,
        "run.md",
        [
          `\`${ctx.leaf} hello\`: print a greeting`,
          `\`${m}.greet(name)\`: the greeting for a name`,
        ],
        `\`\`\`sh\nuv run ${ctx.leaf} --help\n\`\`\`\n\n`,
      ),
    ),
    fileIn(ctx, "docs/run.md", run),
  ];
}
