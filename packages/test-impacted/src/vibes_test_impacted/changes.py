"""What changed, and whether the change forces every test (docs/selection.md).

Two ways to measure a change, the same two vitest has: since a base ref (`--base`, its fork
point with HEAD: CI on a PR) or the uncommitted work (the working tree against HEAD, staged or
not, untracked files included: the commit hooks).
"""

import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from vibes_test_impacted import lockfile

VERSION_LINE = re.compile(r'^[+-]version = "[^"]*"$')
# A change to one of these is a change for every test, unless only `version = "..."` lines moved.
# A workspace member's own `pyproject.toml` is not: it reaches that member and its dependents
# (`manifests.py`); nor is the workspace `uv.lock`: it reaches the members that use what moved
# (`lockfile.py`). The root manifest, or one outside every member, still reaches everything.
FULL_RUN_FILES = ("uv.lock", "pyproject.toml", ".python-version", "pytest.ini")


@dataclass(frozen=True)
class Change:
    """The changed files, and the revisions `git diff` compares to see them."""

    files: list[str]
    revs: tuple[str, ...]
    untracked: frozenset[str] = frozenset()
    base: str | None = None


class GitReader:
    """The one place git runs: (exit code, stdout, stderr) of `git <args>` in `root`. Tests swap
    `reader` for a fake (a fixture, restored after) that answers as git would."""

    def run(self, root: Path, *args: str) -> tuple[int, str, str]:
        done = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=False)
        return done.returncode, done.stdout, done.stderr


reader = GitReader()


def git(root: Path, *args: str) -> str:
    code, out, err = reader.run(root, *args)
    if code:
        raise RuntimeError(f"git {' '.join(args)}: {err.strip()}")
    return out


def since(root: Path, base: str) -> Change:
    """The files HEAD changed since its fork point with `base` (committed changes only)."""
    fork = git(root, "merge-base", base, "HEAD").strip()
    names = git(root, "diff", "--name-only", "--no-renames", fork, "HEAD").splitlines()
    return Change(files=[n for n in names if n], revs=(fork, "HEAD"), base=base)


def uncommitted(root: Path) -> Change:
    """The working tree against HEAD: staged and unstaged edits, and untracked files."""
    git(root, "rev-parse", "--verify", "-q", "HEAD")  # no commit yet: nothing to measure from
    names = git(root, "diff", "--name-only", "--no-renames", "HEAD").splitlines()
    others = git(root, "ls-files", "--others", "--exclude-standard").splitlines()
    files = sorted({n for n in [*names, *others] if n})
    return Change(files=files, revs=("HEAD",), untracked=frozenset(o for o in others if o))


def only_version_lines(root: Path, change: Change, path: str) -> bool:
    """Whether the change to `path` is only `version = "..."` lines: a workspace member's bump,
    which the release ceremony commits on every PR that versions and which no test can tell."""
    if path in change.untracked:
        return False
    diff = git(root, "diff", "-U0", "--no-renames", *change.revs, "--", path).splitlines()
    edits = [line for line in diff if line[:1] in "+-" and not line.startswith(("+++", "---"))]
    return all(VERSION_LINE.match(line) for line in edits)


def full_run_reason(root: Path, change: Change, members: list[str]) -> str:
    """Why every test runs, or "" when the files leave it to the import graph.

    The root manifest (or one outside every member), the lockfile or the Python pin, beyond a
    version line; and a `conftest.py` outside every workspace member (it applies to tests the
    per-member analysis would not look at).
    """
    for name in change.files:
        base = Path(name).name
        if base == "pyproject.toml" and name != base and member_manifest(name, members):
            continue  # a member's own manifest: changed_manifests
        if name == "uv.lock":
            continue  # the workspace lock: lock_reach
        if base in FULL_RUN_FILES and not only_version_lines(root, change, name):
            return f"{name} changed"
        if base == "conftest.py" and member_of(name, members) is None:
            return f"{name} changed"
    return ""


def member_of(path: str, members: list[str]) -> str | None:
    """The workspace member a repo-relative path is inside, the deepest one."""
    found = [m for m in members if path.startswith(m.rstrip("/") + "/")]
    return max(found, key=len) if found else None


def member_manifest(path: str, members: list[str]) -> str | None:
    """The member whose own `pyproject.toml` this path is, if it is one."""
    folder = path.rsplit("/", 1)[0] if "/" in path else ""
    return folder if folder in members and path == f"{folder}/pyproject.toml" else None


def changed_manifests(root: Path, change: Change, members: list[str]) -> set[str]:
    """The members whose own `pyproject.toml` changed beyond a version line."""
    found = set()
    for name in change.files:
        member = member_manifest(name, members)
        if member and not only_version_lines(root, change, name):
            found.add(member)
    return found


def lock_reach(root: Path, change: Change) -> tuple[str, set[str]]:
    """What the workspace `uv.lock` change reaches: a reason to run everything, or the members
    that use what moved (`lockfile.py`), which leaves a member's own version bump out. Nothing
    when the lock did not change."""
    if "uv.lock" not in change.files:
        return "", set()
    if "uv.lock" in change.untracked:
        return "uv.lock is new", set()
    old = git(root, "show", f"{change.revs[0]}:uv.lock")
    new = (
        git(root, "show", f"{change.revs[1]}:uv.lock")
        if len(change.revs) > 1
        else (root / "uv.lock").read_text()
    )
    return lockfile.reach(old, new)
