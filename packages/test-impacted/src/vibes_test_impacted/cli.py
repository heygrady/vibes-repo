"""The command line: the routes, one module per command (cli-feature skill)."""

from cyclopts import App

import vibes_test_impacted

app = App(name="test-impacted", help=vibes_test_impacted.__doc__)
app.command(
    "vibes_test_impacted.commands.impacted:impacted",
    name="impacted",
    help="List the test files a change reaches.",
)
app.command(
    "vibes_test_impacted.commands.run:run",
    name="run",
    help="Run the test files a change reaches.",
)


def main() -> None:
    """The `test-impacted` script: exit codes 0 ok, 1 failure, 2 usage."""
    app()


if __name__ == "__main__":
    main()
