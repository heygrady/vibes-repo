import json
import os
from importlib.metadata import version


def test_help_lists_the_commands(cli):
    code, out, _ = cli("--help")
    assert code == 0
    assert "impacted" in out and "run" in out


def test_version_is_the_package_version(cli):
    assert cli("--version") == (0, f"{version('vibes-test-impacted')}\n", "")


def test_unknown_flag_is_a_usage_error_on_stderr(cli):
    code, out, err = cli("impacted", "--bogus")
    assert code == 2
    assert out == ""
    assert "--bogus" in err


def test_impacted_lists_one_path_per_line_or_json(cli, ws):
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert 2\n")
    root = str(ws.root)
    assert cli("impacted", "--root", root)[1] == "packages/c/tests/test_c.py\n"
    answer = json.loads(cli("impacted", "--root", root, "--json")[1])
    assert answer == {"full": False, "reason": "", "tests": ["packages/c/tests/test_c.py"]}


def test_run_passes_when_nothing_is_reached_and_fails_with_pytest(cli, ws, monkeypatch):
    sources = (str(ws.root / f"packages/{n}/src") for n in "abc")
    monkeypatch.setenv("PYTHONPATH", os.pathsep.join(sources))
    assert cli("run", "--root", str(ws.root))[0] == 0
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert False\n")
    code, _, err = cli("run", "--root", str(ws.root), "--", "-q", "-p", "no:cacheprovider")
    assert code == 1
    assert "1 test files reached" in err
