"""A workspace member's manifest changed: its tests and its dependents' run (docs/selection.md).

A member's `pyproject.toml` (a dependency added, an extra, a build setting) can change what its
code does without any import changing, so the import graph cannot see it. It reaches that member
and every member that depends on it, directly or through others: the workspace dependency graph,
read from each member's `[project]` dependencies, its extras and its dependency groups. Only the
root's manifest (pytest settings, the member list, dev dependencies) still reaches every test.
"""

import re
import tomllib
from pathlib import Path

# `name`, then extras, a version or a marker: the distribution name a requirement names.
REQUIREMENT_NAME = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")
TEST_FILE = re.compile(r"^(test_.*|.*_test)\.py$")


def canonical(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def _requirements(data: dict) -> list[str]:
    project = data.get("project", {})
    found = list(project.get("dependencies", []))
    for extra in project.get("optional-dependencies", {}).values():
        found.extend(extra)
    for group in data.get("dependency-groups", {}).values():
        found.extend(r for r in group if isinstance(r, str))
    return found


def graph(root: Path, member_dirs: list[str]) -> tuple[dict[str, str], dict[str, set[str]]]:
    """Each member's distribution name (dir -> name) and the members each one depends on
    (dir -> dirs)."""
    names: dict[str, str] = {}
    data: dict[str, dict] = {}
    for member in member_dirs:
        data[member] = tomllib.loads((root / member / "pyproject.toml").read_text())
        names[member] = canonical(data[member].get("project", {}).get("name", member))
    by_name = {name: member for member, name in names.items()}
    deps: dict[str, set[str]] = {}
    for member, manifest in data.items():
        named = (REQUIREMENT_NAME.match(r) for r in _requirements(manifest))
        deps[member] = {
            by_name[canonical(m.group(1))]
            for m in named
            if m and canonical(m.group(1)) in by_name and by_name[canonical(m.group(1))] != member
        }
    return names, deps


def dependents(changed: set[str], deps: dict[str, set[str]]) -> set[str]:
    """The changed members and every member that reaches one of them through its dependencies."""
    reached = set(changed)
    grew = True
    while grew:
        grew = False
        for member, uses in deps.items():
            if member not in reached and uses & reached:
                reached.add(member)
                grew = True
    return reached


def member_tests(root: Path, member: str) -> list[str]:
    """Every test file inside a member (`test_*.py`, `*_test.py`), repo-relative."""
    base = root / member
    return sorted(
        path.relative_to(root).as_posix()
        for path in base.rglob("*.py")
        if TEST_FILE.match(path.name)
        and not any(
            part.startswith(".") or part == "node_modules" for part in path.relative_to(base).parts
        )
    )
