"""Which Python tests a change reaches (docs/selection.md).

pytest-impacted analyses one namespace module and one tests directory per run, so this runs it
once per changed module and per tests tree, in parallel, and joins the answers. What the import
graph cannot see (a manifest, the lockfile, a file a test reads by path) is decided in
`changes.py` or by the root `impacted_map`.
"""

import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from fnmatch import fnmatchcase
from pathlib import Path

from vibes_test_impacted import changes, manifests, workspace


class Analyser:
    """The one place the `impacted-tests` child runs: (exit code, stdout, stderr) of `command`.
    Tests swap `analyser` for a fake (a fixture, restored after)."""

    def run(self, command: list[str], root: Path) -> tuple[int, str, str]:
        done = subprocess.run(command, cwd=root, capture_output=True, text=True, check=False)
        return done.returncode, done.stdout, done.stderr


analyser = Analyser()


@dataclass
class Selection:
    """The answer: every test (`full`, with the reason), or these test files (maybe none)."""

    full: bool = False
    reason: str = ""
    tests: list[str] = field(default_factory=list)


def modules_to_analyse(
    root: Path, files: list[str], member_dirs: list[str], mappings: list[tuple[str, str]]
) -> list[str]:
    """The modules of each member with a changed file under `src/` or `tests/`, directly or
    through a map entry."""
    targets = list(files)
    for name in files:
        for glob, target in mappings:
            if fnmatchcase(name, glob) or fnmatchcase(Path(name).name, glob):
                targets.append(target)
    touched: set[str] = set()
    for name in targets:
        member = changes.member_of(name, member_dirs)
        rest = name[len(member) + 1 :] if member else ""
        if member and rest.startswith(("src/", "tests/")):
            touched.add(member)
    return sorted(m for member in touched for m in workspace.modules(root, member))


def impacted_in(
    root: Path,
    change: changes.Change,
    ini: Path,
    mappings: list[tuple[str, str]],
    module: str,
    tree: str,
) -> list[str]:
    """pytest-impacted's answer for one module and one tests tree."""
    mode = (
        ["--git-mode=branch", f"--base-branch={change.base}"]
        if change.base
        else ["--git-mode=unstaged"]
    )
    command = [
        str(Path(sys.executable).parent / "impacted-tests"),
        f"--root-dir={root}",
        f"--module={module}",
        f"--tests-dir={tree}",
        *mode,
        "--no-dep-files",
        "--conftest-imports",
        f"--config-file={ini}",
        *(f"--map={glob}={target}" for glob, target in mappings),
    ]
    code, out, err = analyser.run(command, root)
    if code:
        raise RuntimeError(f"impacted-tests failed for {module} in {tree}:\n{err[-2000:]}")
    lines = (line.strip() for line in out.splitlines())
    return [Path(line).relative_to(root).as_posix() for line in lines if line.startswith("/")]


def select(root: Path, base: str | None = None) -> Selection:
    """The tests the change reaches: since `base`'s fork point with HEAD, or, with no base, the
    uncommitted work."""
    root = root.resolve()
    try:
        change = changes.since(root, base) if base else changes.uncommitted(root)
    except RuntimeError as err:  # no history to measure from: run everything
        return Selection(full=True, reason=str(err))
    member_dirs = workspace.members(root)
    if reason := changes.full_run_reason(root, change, member_dirs):
        return Selection(full=True, reason=reason)
    reason, locked = changes.lock_reach(root, change)
    if reason:
        return Selection(full=True, reason=reason)
    found: set[str] = set()
    for member in locked:
        found.update(manifests.member_tests(root, member))
    if touched := changes.changed_manifests(root, change, member_dirs):
        _, deps = manifests.graph(root, member_dirs)
        for member in manifests.dependents(touched, deps):
            found.update(manifests.member_tests(root, member))
    mappings = workspace.impacted_map(root)
    analysed = modules_to_analyse(root, change.files, member_dirs, mappings)
    trees = workspace.trees(root, member_dirs)
    with tempfile.TemporaryDirectory() as folder:
        ini = workspace.write_import_roots(root, member_dirs, Path(folder))
        runs = [(module, tree) for module in analysed for tree in trees]
        with ThreadPoolExecutor() as pool:
            for tests in pool.map(
                lambda run: impacted_in(root, change, ini, mappings, *run),
                runs,
            ):
                found.update(tests)
    return Selection(tests=sorted(test for test in found if (root / test).is_file()))
