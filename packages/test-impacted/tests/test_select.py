import subprocess

from vibes_test_impacted.select import select

BOTH = ["packages/a/tests/test_a.py", "packages/b/tests/test_b.py"]


def reached(ws, base=None):
    return select(ws.root, base).tests


def test_a_change_reaches_the_tests_that_import_it_even_through_a_package_init(ws):
    ws.write("packages/a/src/ws_a/core.py", "VALUE = 2\n")
    # test_b imports ws_b.use, which imports ws_a inside a function; core reaches it via __init__.
    assert reached(ws, ws.commit()) == BOTH


def test_a_change_to_an_unrelated_package_reaches_only_its_own_tests(ws):
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert 1 == 1\n")
    assert reached(ws, ws.commit()) == ["packages/c/tests/test_c.py"]


def test_no_python_change_selects_nothing(ws):
    ws.write("docs/notes.md", "notes\n")
    selection = select(ws.root, ws.commit())
    assert (selection.full, selection.tests) == (False, [])


def test_a_data_file_named_in_the_map_counts_as_the_code_that_reads_it(ws):
    ws.write("packages/a/src/ws_a/data.json", "{}\n")
    assert reached(ws, ws.commit()) == BOTH


def test_a_version_bump_in_a_manifest_and_the_lockfile_selects_nothing(ws):
    ws.write("packages/a/pyproject.toml", '[project]\nname = "ws-a"\nversion = "0.1.1"\n')
    ws.write("uv.lock", 'version = 1\n\n[[package]]\nname = "ws-a"\nversion = "0.1.1"\n')
    selection = select(ws.root, ws.commit())
    assert (selection.full, selection.tests) == (False, [])


def test_a_member_manifest_reaches_its_tests_and_its_dependents_tests(ws):
    # b depends on a (declared); c depends on b through a dependency group: both reach a's change.
    ws.write(
        "packages/b/pyproject.toml",
        '[project]\nname = "ws-b"\nversion = "0.1.0"\ndependencies = ["ws-a>=0.1"]\n',
    )
    ws.write(
        "packages/c/pyproject.toml",
        '[project]\nname = "ws-c"\nversion = "0.1.0"\n\n[dependency-groups]\ndev = ["ws_b"]\n',
    )
    ws.commit("declare")
    ws.write(
        "packages/a/pyproject.toml",
        '[project]\nname = "ws-a"\nversion = "0.1.0"\ndependencies = ["numpy"]\n',
    )
    selection = select(ws.root, ws.commit())
    assert (selection.full, selection.tests) == (
        False,
        ["packages/a/tests/test_a.py", "packages/b/tests/test_b.py", "packages/c/tests/test_c.py"],
    )


def test_a_member_manifest_with_no_dependents_reaches_only_its_own_tests(ws):
    ws.write(
        "packages/c/pyproject.toml",
        '[project]\nname = "ws-c"\nversion = "0.1.0"\ndependencies = ["numpy"]\n',
    )
    selection = select(ws.root, ws.commit())
    assert (selection.full, selection.tests) == (False, ["packages/c/tests/test_c.py"])


def test_the_root_manifest_still_runs_everything(ws):
    root = (ws.root / "pyproject.toml").read_text()
    ws.write("pyproject.toml", root + '\n[dependency-groups]\ndev = ["pytest"]\n')
    selection = select(ws.root, ws.commit())
    assert selection.full and selection.reason == "pyproject.toml changed"


def test_any_other_manifest_or_lockfile_change_runs_everything(ws):
    ws.write("uv.lock", 'version = 1\n\n[[package]]\nname = "ws-a"\nversion = "0.1.0"\n#\n')
    selection = select(ws.root, ws.commit())
    assert selection.full and "uv.lock" in selection.reason


def test_a_conftest_outside_every_member_runs_everything(ws):
    ws.write("packages/conftest.py", "")
    selection = select(ws.root, ws.commit())
    assert selection.full and "packages/conftest.py" in selection.reason


def test_a_base_that_does_not_exist_runs_everything(ws):
    assert select(ws.root, "no-such-ref").full


def test_uncommitted_work_is_measured_against_head_staged_or_not(ws):
    ws.write("packages/a/src/ws_a/core.py", "VALUE = 3\n")
    assert reached(ws) == BOTH


def test_an_untracked_test_file_is_reached(ws):
    ws.write("packages/c/tests/test_new.py", "def test_new():\n    assert True\n")
    assert reached(ws) == ["packages/c/tests/test_new.py"]


def test_a_clean_tree_reaches_nothing(ws):
    selection = select(ws.root)
    assert (selection.full, selection.tests) == (False, [])


def test_an_uncommitted_version_bump_selects_nothing_and_a_new_member_reaches_its_own_tests(ws):
    ws.write("packages/a/pyproject.toml", '[project]\nname = "ws-a"\nversion = "0.2.0"\n')
    assert select(ws.root).full is False
    ws.write("packages/d/pyproject.toml", '[project]\nname = "ws-d"\nversion = "0.1.0"\n')
    ws.write("packages/d/tests/test_d.py", "def test_d():\n    assert True\n")
    selection = select(ws.root)
    assert (selection.full, selection.tests) == (False, ["packages/d/tests/test_d.py"])


def test_a_repo_with_no_commit_runs_everything(tmp_path):
    subprocess.run(["git", "init", "-q"], cwd=tmp_path, check=True)
    assert select(tmp_path).full


def test_importing_one_module_of_a_package_reaches_a_change_its_init_loads(ws):
    # `from ws_a.other import OTHER` runs ws_a/__init__.py, which imports ws_a.core: the
    # package_init extension's edge, which pytest-impacted alone does not draw.
    ws.write("packages/a/src/ws_a/other.py", "OTHER = 1\n")
    ws.write(
        "packages/c/tests/test_sub.py",
        "from ws_a.other import OTHER\n\n\ndef test_sub():\n    assert OTHER\n",
    )
    ws.commit()
    ws.write("packages/a/src/ws_a/core.py", "VALUE = 4\n")
    assert "packages/c/tests/test_sub.py" in reached(ws)
