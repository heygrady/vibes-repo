/** The boundary and CLI tests of a `py-store` (placeholders: `py-store-src.ts`). */

const BOUNDARY = String.raw`"""Nothing outside this package opens the store's files or catalog by path (docs/overview.md).

A text scan of the repo's Python for the store's catalog file and default folder. It reports a
place to look, not a proof: a line that was reviewed carries the accept marker with its reason,
    # @leaf@: direct (why this reads the files itself)
The scanner is this template's own copy; when a second store runs it, it moves to
vibes_store.testing.
"""

import os
import re
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[1]
PATTERNS = [re.compile(p) for p in (r"@leaf@\.sqlite", r"\.local/data/@leaf@")]
ACCEPT = re.compile(r"# @leaf@: direct \(.+\)")
SKIP = {".git", ".venv", "node_modules", ".local", ".devnotes", ".yarn", "__pycache__"}


def repo_root() -> Path:
    for folder in PACKAGE.parents:
        if (folder / ".git").exists() or (folder / "uv.lock").exists():
            return folder
    return PACKAGE.parents[1]


def direct_opens(root: Path, package: Path = PACKAGE) -> list[str]:
    """path:line of each line under root, outside package, that names the store's files and
    does not carry the accept marker."""
    found = []
    for folder, dirs, names in os.walk(root):
        dirs[:] = sorted(d for d in dirs if d not in SKIP and not d.endswith(".egg-info"))
        if Path(folder).resolve().is_relative_to(package.resolve()):
            continue
        for name in sorted(n for n in names if n.endswith(".py")):
            path = Path(folder) / name
            lines = path.read_text(errors="replace").splitlines()
            for number, line in enumerate(lines, 1):
                if any(p.search(line) for p in PATTERNS) and not ACCEPT.search(line):
                    found.append(f"{path.relative_to(root)}:{number}")
    return found


def test_no_code_outside_the_package_opens_the_stores_files():
    assert direct_opens(repo_root()) == []


def test_the_scanner_finds_a_direct_open_and_honours_the_marker(tmp_path):
    package = tmp_path / "packages" / "@leaf@"
    (package / "src").mkdir(parents=True)
    (package / "src" / "own.py").write_text('open(".local/data/@leaf@/@leaf@.sqlite")\n')
    other = tmp_path / "packages" / "other"
    other.mkdir()
    (other / "bad.py").write_text('import sqlite3\nsqlite3.connect("x/@leaf@.sqlite")\n')
    path = ".local/data/@leaf@"
    (other / "ok.py").write_text(f"p = {path!r}  # @leaf@: direct (a one-off export)\n")
    (other / "empty.py").write_text(f"p = {path!r}  # @leaf@: direct ()\n")
    assert direct_opens(tmp_path, package) == [
        "packages/other/bad.py:2",
        "packages/other/empty.py:1",
    ]
`;

const CLI_TEST = String.raw`import json
from importlib.metadata import version

import pytest


@pytest.fixture
def root(tmp_path):
    return str(tmp_path / "store")


def test_help_lists_the_commands_and_each_names_its_flags(cli):
    code, out, _ = cli("--help")
    assert code == 0
    assert all(name in out for name in ("status", "verify", "publish"))
    for command, flags in (
        ("status", ("--root", "--json")),
        ("verify", ("--root", "--json")),
        ("publish", ("--root", "--source", "--json")),
    ):
        code, out, _ = cli(command, "--help")
        assert code == 0
        assert all(flag in out for flag in flags)


def test_version_is_the_package_version(cli):
    assert cli("--version") == (0, f"{version('@name@')}\n", "")


def test_usage_errors_exit_2_with_nothing_on_stdout(cli):
    for argv in (("nope",), ("status", "--no-such-flag"), ("verify", "extra")):
        code, out, err = cli(*argv)
        assert (code, out) == (2, "")
        assert err


def test_publish_writes_the_toy_dataset_then_the_next_version(cli, root):
    assert cli("publish", "--root", root) == (0, "published readings v1: 1 files, 3 rows\n", "")
    code, out, _ = cli("publish", "--root", root, "--json")
    assert code == 0
    assert json.loads(out) == {
        "dataset": "readings",
        "version": "v2",
        "location": "datasets/readings/v2",
        "files": 1,
        "rows": 3,
    }


def test_publish_refuses_a_bad_source_with_exit_1_and_registers_nothing(cli, root, tmp_path):
    import pyarrow as pa
    import pyarrow.parquet as pq

    bad = tmp_path / "bad.parquet"
    pq.write_table(pa.table({"key": ["a"]}), bad)
    code, out, err = cli("publish", "--root", root, "--source", str(bad))
    assert (code, out) == (1, "")
    assert "refused" in err
    assert json.loads(cli("status", "--root", root, "--json")[1])["datasets"][0]["versions"] == 0
    assert cli("publish", "nope", "--root", root)[0] == 1
    assert cli("publish", "--root", root, "--source", str(tmp_path / "gone"))[0] == 1


def test_status_reports_what_is_held_as_text_or_json(cli, root):
    code, out, err = cli("status", "--root", root, "--json")
    assert (code, json.loads(out), "no store" in err) == (0, {"datasets": []}, True)
    cli("publish", "--root", root)
    held = json.loads(cli("status", "--root", root, "--json")[1])["datasets"][0]
    assert (held["dataset"], held["versions"], held["files"], held["rows"]) == ("readings", 1, 1, 3)
    assert cli("status", "--root", root)[1].startswith("readings")


def test_verify_exits_0_when_whole_and_1_when_damaged_or_missing(cli, root, tmp_path):
    assert cli("verify", "--root", root)[0] == 1
    cli("publish", "--root", root)
    code, out, _ = cli("verify", "--root", root)
    assert (code, out) == (0, "1 versions checked\nok: nothing missing or altered\n")
    (tmp_path / "store" / "datasets" / "readings" / "v1" / "part-0.parquet").write_bytes(b"x")
    code, out, _ = cli("verify", "--root", root, "--json")
    report = json.loads(out)
    assert (code, report["checked"], len(report["damaged"])) == (1, 1, 1)
`;

export const OUTER_TESTS: Record<string, string> = {
  "test_boundary.py": BOUNDARY,
  "test_cli.py": CLI_TEST,
};
