import json
from importlib.metadata import version

from vibes_test_impacted.commands import run as run_command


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


def test_impacted_lists_one_path_per_line_or_json(cli, ws, analyse):
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert 2\n")
    analyse({"packages/c/src/ws_c": ["packages/c/tests/test_c.py"]})
    root = str(ws.root)
    assert cli("impacted", "--root", root)[1] == "packages/c/tests/test_c.py\n"
    answer = json.loads(cli("impacted", "--root", root, "--json")[1])
    assert answer == {"full": False, "reason": "", "tests": ["packages/c/tests/test_c.py"]}


class FakePytest:
    """The child pytest: records each command and exits with `code`."""

    def __init__(self, code: int):
        self.code, self.calls = code, []

    def run(self, command, cwd):
        self.calls.append((command, cwd))
        return self.code


def test_run_passes_when_nothing_is_reached_and_fails_with_pytest(cli, ws, analyse, monkeypatch):
    child = FakePytest(1)
    monkeypatch.setattr(run_command, "runner", child)
    assert cli("run", "--root", str(ws.root))[0] == 0
    assert child.calls == []  # nothing reached: no pytest at all
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert False\n")
    analyse({"packages/c/src/ws_c": ["packages/c/tests/test_c.py"]})
    code, _, err = cli("run", "--root", str(ws.root), "--", "-q", "-p", "no:cacheprovider")
    assert code == 1  # pytest's exit code
    assert "1 test files reached" in err
    [(command, cwd)] = child.calls
    args = ["-q", "-p", "no:cacheprovider", "packages/c/tests/test_c.py"]
    assert command[1:] == ["-m", "pytest", *args]
    assert cwd == ws.root


def test_run_counts_a_reached_file_whose_tests_are_all_deselected_as_a_pass(
    cli, ws, analyse, monkeypatch
):
    monkeypatch.setattr(run_command, "runner", FakePytest(run_command.NO_TESTS_COLLECTED))
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert 3\n")
    analyse({"packages/c/src/ws_c": ["packages/c/tests/test_c.py"]})
    assert cli("run", "--root", str(ws.root))[0] == 0
