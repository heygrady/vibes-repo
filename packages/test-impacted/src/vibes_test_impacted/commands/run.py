import subprocess
import sys
from pathlib import Path

from vibes_test_impacted.commands.impacted import root_of
from vibes_test_impacted.select import select

NO_TESTS_COLLECTED = 5


class PytestRunner:
    """The one place the child pytest runs; tests swap `runner` for a fake (a fixture)."""

    def run(self, command: list[str], cwd: Path) -> int:
        return subprocess.run(command, cwd=cwd, check=False).returncode


runner = PytestRunner()


def run(*args: str, base: str | None = None, root: Path | None = None) -> int:
    """Run pytest on the test files the change reaches.

    Every test runs when a change forces it (a manifest, the lockfile, no history). No test
    reached is a pass, and so is a reached file whose tests the repo's markers deselect.
    Otherwise the exit code is pytest's.

    Parameters
    ----------
    args
        Passed on to pytest, after `--`.
    base
        Measure the change since this ref's fork point with HEAD (CI: `HEAD^1`). Without it,
        the uncommitted work: the working tree against HEAD, untracked files included.
    root
        The repo root; the git top level by default.
    """
    top = root_of(root)
    selection = select(top, base)
    if selection.full:
        print(f"test-impacted: every test runs ({selection.reason})", file=sys.stderr)
        command = [sys.executable, "-m", "pytest", *args]
    elif not selection.tests:
        print("test-impacted: no Python test is reached by the change", file=sys.stderr)
        return 0
    else:
        print(f"test-impacted: {len(selection.tests)} test files reached", file=sys.stderr)
        command = [sys.executable, "-m", "pytest", *args, *selection.tests]
    code = runner.run(command, top)
    return 0 if code == NO_TESTS_COLLECTED and not selection.full else code
