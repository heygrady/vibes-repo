import difflib
import subprocess
from pathlib import Path

import pytest

from vibes_test_impacted import changes, select
from vibes_test_impacted.cli import app


def git(root: Path, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "user.email=t@example.invalid", "-c", "user.name=t", *args],
        cwd=root,
        check=True,
        capture_output=True,
    )


ROOT_PYPROJECT = """\
[project]
name = "ws"
version = "0.0.0"

[tool.uv.workspace]
members = ["packages/*"]

[tool.pytest.ini_options]
impacted_map = ["packages/a/src/ws_a/data.json=packages/a/src/ws_a/core.py"]
"""


class Workspace:
    """A three-member uv workspace, committed: `b` imports `a` inside a function, `a`'s
    `__init__` re-exports its module, `c` stands alone. Each commit is a snapshot of the files;
    with `real`, a real git repo is committed beside it (the import-graph tests, whose child
    analysis reads git itself)."""

    def __init__(self, root: Path, real: bool = False):
        self.root = root
        self.real = real
        self.commits: list[dict[str, str]] = []
        if real:
            git(root, "init", "-q", "-b", "main")

    def write(self, name: str, text: str) -> None:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def tree(self) -> dict[str, str]:
        return {
            p.relative_to(self.root).as_posix(): p.read_text()
            for p in sorted(self.root.rglob("*"))
            if p.is_file() and ".git" not in p.relative_to(self.root).parts
        }

    def commit(self, message: str = "change") -> str:
        """Commit everything; return the ref of the commit before."""
        self.commits.append(self.tree())
        if self.real:
            git(self.root, "add", "-A")
            git(self.root, "commit", "-q", "-m", message)
        return "HEAD~1"


class FakeGit:
    """Answers the git reads `changes.py` makes from the workspace's snapshots, as git would:
    rev-parse, merge-base, diff --name-only, ls-files --others, diff -U0 and show. Every call is
    recorded in `calls`; a read it does not know fails the test. No process is started."""

    def __init__(self, ws: Workspace):
        self.ws = ws
        self.calls: list[tuple[str, ...]] = []

    def rev(self, ref: str) -> dict[str, str] | None:
        head = len(self.ws.commits) - 1
        index = {"HEAD": head, "main": head}.get(ref)
        if ref.startswith("HEAD~") and ref[5:].isdigit():
            index = head - int(ref[5:])
        elif ref.startswith("c") and ref[1:].isdigit():
            index = int(ref[1:])
        return self.ws.commits[index] if index is not None and 0 <= index <= head else None

    def run(self, root: Path, *args: str) -> tuple[int, str, str]:
        assert root.resolve() == self.ws.root.resolve()
        self.calls.append(args)
        head = self.rev("HEAD")
        match args:
            case ("rev-parse", "--verify", "-q", "HEAD"):
                return (0, "head\n", "") if head is not None else (1, "", "")
            case ("merge-base", base, "HEAD"):
                if self.rev(base) is None:
                    return 128, "", f"fatal: Not a valid object name {base}"
                index = {"HEAD": 0, "main": 0}.get(base, int(base[5:]) if "~" in base else 0)
                return 0, f"c{len(self.ws.commits) - 1 - index}\n", ""
            case ("diff", "--name-only", "--no-renames", old, "HEAD"):
                return 0, names(self.rev(old) or {}, head or {}), ""
            case ("diff", "--name-only", "--no-renames", "HEAD"):
                tree = self.ws.tree()
                tracked = {k: tree.get(k) for k in head or {}}
                return 0, names(head or {}, {k: v for k, v in tracked.items() if v is not None}), ""
            case ("ls-files", "--others", "--exclude-standard"):
                return 0, "".join(f"{p}\n" for p in self.ws.tree() if p not in (head or {})), ""
            case ("diff", "-U0", "--no-renames", *revs, "--", path):
                old = (self.rev(revs[0]) or {}).get(path, "")
                new = (
                    (self.rev(revs[1]) or {}).get(path, "")
                    if len(revs) > 1
                    else ((self.ws.root / path).read_text())
                )
                lines = difflib.unified_diff(
                    old.splitlines(), new.splitlines(), f"a/{path}", f"b/{path}", n=0,
                    lineterm="",
                )  # fmt: skip
                return 0, "\n".join(lines) + "\n", ""
            case ("show", spec):
                ref, _, path = spec.partition(":")
                snap = self.rev(ref)
                if snap is None or path not in snap:
                    return 128, "", f"fatal: path '{path}' does not exist in '{ref}'"
                return 0, snap[path], ""
        raise AssertionError(f"the fake git has no answer for: git {' '.join(args)}")


def names(old: dict[str, str], new: dict[str, str]) -> str:
    return "".join(f"{p}\n" for p in sorted(set(old) | set(new)) if old.get(p) != new.get(p))


def make_ws(root: Path, real: bool = False) -> Workspace:
    w = Workspace(root, real)
    w.write("pyproject.toml", ROOT_PYPROJECT)
    w.write("uv.lock", 'version = 1\n\n[[package]]\nname = "ws-a"\nversion = "0.1.0"\n')
    for name in ("a", "b", "c"):
        manifest = f'[project]\nname = "ws-{name}"\nversion = "0.1.0"\n'
        w.write(f"packages/{name}/pyproject.toml", manifest)
        w.write(f"packages/{name}/src/ws_{name}/__init__.py", "")
    w.write("packages/a/src/ws_a/core.py", "VALUE = 1\n")
    w.write("packages/a/src/ws_a/__init__.py", "from ws_a.core import VALUE\n")
    w.write(
        "packages/a/tests/test_a.py",
        "from ws_a import VALUE\n\n\ndef test_a():\n    assert VALUE\n",
    )
    w.write(
        "packages/b/src/ws_b/use.py",
        "def use():\n    from ws_a import VALUE\n\n    return VALUE\n",
    )
    w.write(
        "packages/b/tests/test_b.py",
        "from ws_b.use import use\n\n\ndef test_b():\n    assert use()\n",
    )
    w.write("packages/c/tests/test_c.py", "def test_c():\n    assert True\n")
    w.commit("base")
    return w


class NoAnalyser:
    """The `impacted-tests` child for tests whose change reaches no module: never called."""

    def run(self, command: list[str], root: Path) -> tuple[int, str, str]:
        raise AssertionError(f"this test should not reach the import analysis: {command}")


class FakeAnalyser:
    """The `impacted-tests` child as a table: `answers[module]` is the test files (repo-relative)
    pytest-impacted would name for that module. Every command is recorded in `calls`."""

    def __init__(self, root: Path, answers: dict[str, list[str]]):
        self.root, self.answers = root, answers
        self.calls: list[list[str]] = []

    def run(self, command: list[str], root: Path) -> tuple[int, str, str]:
        self.calls.append(command)
        module = next(a.split("=", 1)[1] for a in command if a.startswith("--module="))
        return 0, "".join(f"{self.root / t}\n" for t in self.answers.get(module, [])), ""

    def modules(self) -> list[str]:
        flags = (a for c in self.calls for a in c if a.startswith("--module="))
        return sorted(a.split("=", 1)[1] for a in flags)


@pytest.fixture
def analyse(ws: Workspace, monkeypatch: pytest.MonkeyPatch):
    """Swap in a FakeAnalyser answering from `answers`; return it."""

    def install(answers: dict[str, list[str]]) -> FakeAnalyser:
        fake = FakeAnalyser(ws.root.resolve(), answers)
        monkeypatch.setattr(select, "analyser", fake)
        return fake

    return install


@pytest.fixture
def ws(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Workspace:
    """The workspace on a fake git; the import analysis is not expected."""
    w = make_ws(tmp_path)
    monkeypatch.setattr(changes, "reader", FakeGit(w))
    monkeypatch.setattr(select, "analyser", NoAnalyser())
    return w


@pytest.fixture
def bare_ws(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Workspace:
    """An empty repo with no commit yet, on the fake git."""
    w = Workspace(tmp_path)
    monkeypatch.setattr(changes, "reader", FakeGit(w))
    return w


@pytest.fixture
def real_ws(tmp_path: Path) -> Workspace:
    """The workspace in a real git repo, for the import-graph tests (process-baseline.txt)."""
    return make_ws(tmp_path, real=True)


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
