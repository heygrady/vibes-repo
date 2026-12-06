import subprocess
from pathlib import Path

import pytest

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
    """A three-member uv workspace in a git repo, committed: `b` imports `a` inside a function,
    `a`'s `__init__` re-exports its module, `c` stands alone."""

    def __init__(self, root: Path):
        self.root = root

    def write(self, name: str, text: str) -> None:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)

    def commit(self, message: str = "change") -> str:
        """Commit everything; return the ref of the commit before."""
        git(self.root, "add", "-A")
        git(self.root, "commit", "-q", "-m", message)
        return "HEAD~1"


@pytest.fixture
def ws(tmp_path: Path) -> Workspace:
    root = tmp_path
    git(root, "init", "-q", "-b", "main")
    w = Workspace(root)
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
