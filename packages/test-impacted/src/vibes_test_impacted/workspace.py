"""The uv workspace as pytest-impacted needs it: members, their modules, the tests trees, the map.

Read from the root `pyproject.toml`: `[tool.uv.workspace]` for the members, and pytest's own
settings (`[tool.pytest.ini_options]`) for `testpaths` and `impacted_map`.
"""

import tomllib
from fnmatch import fnmatchcase
from pathlib import Path


def settings(root: Path) -> dict:
    path = root / "pyproject.toml"
    return tomllib.loads(path.read_text()) if path.is_file() else {}


def members(root: Path) -> list[str]:
    """The workspace members, repo-relative (`packages/x`): the globs in `members`, less `exclude`,
    each a folder with a `pyproject.toml`."""
    workspace = settings(root).get("tool", {}).get("uv", {}).get("workspace", {})
    excluded = workspace.get("exclude", [])
    found: set[str] = set()
    for glob in workspace.get("members", []):
        for path in root.glob(glob):
            name = path.relative_to(root).as_posix()
            if (path / "pyproject.toml").is_file() and not any(
                fnmatchcase(name, e) for e in excluded
            ):
                found.add(name)
    return sorted(found)


def modules(root: Path, member: str) -> list[str]:
    """A member's top-level modules as paths (`packages/x/src/vibes_x`): pytest-impacted reads a
    `src/` layout only from a path; the bare import name is "not found"."""
    src = root / member / "src"
    if not src.is_dir():
        return []
    return sorted(
        path.relative_to(root).as_posix()
        for path in src.iterdir()
        if path.is_dir() and any(path.glob("*.py"))
    )


def trees(root: Path, member_dirs: list[str]) -> list[str]:
    """The tests trees, one pytest-impacted run each: the top folders the members sit in
    (`packages`, `tools`), and any plain `testpaths` folder outside them."""
    found = {m.split("/", 1)[0] for m in member_dirs if "/" in m}
    options = settings(root).get("tool", {}).get("pytest", {}).get("ini_options", {})
    for path in options.get("testpaths", []):
        top = path.split("/", 1)[0]
        if not any(c in path for c in "*?[") and top not in found and (root / path).is_dir():
            found.add(path)
    return sorted(found)


def impacted_map(root: Path) -> list[tuple[str, str]]:
    """`impacted_map` from the root pytest settings, as (glob, path) pairs: files read by path,
    named as the code that reads them."""
    options = settings(root).get("tool", {}).get("pytest", {}).get("ini_options", {})
    pairs = (entry.split("=", 1) for entry in options.get("impacted_map", []))
    return [(glob, target) for glob, target in pairs]


def write_import_roots(root: Path, member_dirs: list[str], folder: Path) -> Path:
    """The settings file pytest-impacted reads: every member's `src/` as an import root.

    Without them a module imported by name is only found for the one module a run analyses, so a
    chain through two packages breaks. A file of its own keeps the repo's pytest settings as they
    are.
    """
    roots = [root / m / "src" for m in member_dirs if (root / m / "src").is_dir()]
    lines = ["[pytest]", "pythonpath ="] + [f"    {path}" for path in roots]
    path = folder / "impacted.ini"
    path.write_text("\n".join(lines) + "\n")
    return path
