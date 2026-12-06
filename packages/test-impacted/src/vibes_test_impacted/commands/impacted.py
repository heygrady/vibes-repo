import json
import sys
from pathlib import Path
from typing import Annotated

from cyclopts import Parameter

from vibes_test_impacted.changes import git
from vibes_test_impacted.select import select


def root_of(root: Path | None) -> Path:
    return root or Path(git(Path.cwd(), "rev-parse", "--show-toplevel").strip())


def impacted(
    *,
    base: str | None = None,
    root: Path | None = None,
    as_json: Annotated[bool, Parameter(name="--json")] = False,
):
    """List the Python test files the change reaches.

    One path per line; nothing when none is reached. When a change forces a full run
    (a manifest, the lockfile), the reason goes to stderr and the list is empty, with
    `--json` saying `full`.

    Parameters
    ----------
    base
        Measure the change since this ref's fork point with HEAD (CI: `HEAD^1`). Without it,
        the uncommitted work: the working tree against HEAD, untracked files included.
    root
        The repo root; the git top level by default.
    as_json
        Print `{"full": ..., "reason": ..., "tests": [...]}`, for programs.
    """
    selection = select(root_of(root), base)
    if as_json:
        print(
            json.dumps(
                {"full": selection.full, "reason": selection.reason, "tests": selection.tests}
            )
        )
        return
    if selection.full:
        print(f"full run: {selection.reason}", file=sys.stderr)
    if selection.tests:
        print("\n".join(selection.tests))
