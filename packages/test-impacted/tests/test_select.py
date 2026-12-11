from vibes_test_impacted.select import select

BOTH = ["packages/a/tests/test_a.py", "packages/b/tests/test_b.py"]


def reached(ws, base=None):
    return select(ws.root, base).tests


def test_a_change_reaches_the_tests_that_import_it_even_through_a_package_init(real_ws):
    ws = real_ws
    ws.write("packages/a/src/ws_a/core.py", "VALUE = 2\n")
    # test_b imports ws_b.use, which imports ws_a inside a function; core reaches it via __init__.
    assert reached(ws, ws.commit()) == BOTH


def test_a_change_to_an_unrelated_package_reaches_only_its_own_tests(ws, analyse):
    ws.write("packages/c/tests/test_c.py", "def test_c():\n    assert 1 == 1\n")
    fake = analyse({"packages/c/src/ws_c": ["packages/c/tests/test_c.py"]})
    assert reached(ws, ws.commit()) == ["packages/c/tests/test_c.py"]
    assert fake.modules() == ["packages/c/src/ws_c"]  # only the changed member is analysed
    assert all("--git-mode=branch" in c and "--base-branch=HEAD~1" in c for c in fake.calls)


def test_no_python_change_selects_nothing(ws):
    ws.write("docs/notes.md", "notes\n")
    selection = select(ws.root, ws.commit())
    assert (selection.full, selection.tests) == (False, [])


def test_a_data_file_named_in_the_map_counts_as_the_code_that_reads_it(ws, analyse):
    ws.write("packages/a/src/ws_a/data.json", "{}\n")
    fake = analyse({"packages/a/src/ws_a": BOTH})
    assert reached(ws, ws.commit()) == BOTH
    assert fake.modules() == ["packages/a/src/ws_a"]  # the map sends the data file to ws_a
    mapping = "--map=packages/a/src/ws_a/data.json=packages/a/src/ws_a/core.py"
    assert all(mapping in c for c in fake.calls)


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


def lock(numpy="2.0.0", pytest="8.4.0", python=">=3.13", orphan="1.0") -> str:
    """A uv.lock for the fixture: the virtual root uses pytest, a uses numpy, b uses a, c none."""
    registry = 'source = { registry = "https://pypi.org/simple" }'
    return f"""version = 1
requires-python = "{python}"

[manifest]
members = ["ws", "ws-a", "ws-b", "ws-c"]

[[package]]
name = "numpy"
version = "{numpy}"
{registry}

[[package]]
name = "orphan"
version = "{orphan}"
{registry}

[[package]]
name = "pytest"
version = "{pytest}"
{registry}

[[package]]
name = "ws"
version = "0.0.0"
source = {{ virtual = "." }}

[package.dev-dependencies]
dev = [{{ name = "pytest" }}]

[[package]]
name = "ws-a"
version = "0.1.0"
source = {{ editable = "packages/a" }}
dependencies = [{{ name = "numpy" }}]

[[package]]
name = "ws-b"
version = "0.1.0"
source = {{ editable = "packages/b" }}
dependencies = [{{ name = "ws-a" }}]

[[package]]
name = "ws-c"
version = "0.1.0"
source = {{ editable = "packages/c" }}
"""


def locked(ws, **moved):
    ws.write("uv.lock", lock())
    ws.commit("lock")
    ws.write("uv.lock", lock(**moved))
    return select(ws.root, ws.commit())


def test_a_lock_bump_reaches_the_members_that_use_what_moved(ws):
    selection = locked(ws, numpy="2.1.0")
    assert (selection.full, selection.tests) == (False, BOTH)


def test_a_lock_bump_of_what_only_the_root_uses_runs_everything(ws):
    selection = locked(ws, pytest="8.5.0")
    assert selection.full and "pytest" in selection.reason


def test_a_bump_of_what_a_root_without_a_project_uses_runs_everything(ws):
    # No root package entry: the root's groups are only in the manifest (tecmo's layout).
    def rootless(**moved):
        text = lock(**moved).replace('members = ["ws", ', "members = [")
        start = text.index('[[package]]\nname = "ws"\n')
        end = text.index("[[package]]", start + 1)
        text = text[:start] + text[end:]
        return text

    groups = '\n[manifest.dependency-groups]\ndev = [{ name = "pytest" }]\n'
    members = 'members = ["ws-a", "ws-b", "ws-c"]\n'
    base = rootless().replace(members, members + groups)
    ws.write("uv.lock", base)
    ws.commit("lock")
    ws.write("uv.lock", base.replace('version = "8.4.0"', 'version = "8.5.0"'))
    selection = select(ws.root, ws.commit())
    assert selection.full and "pytest" in selection.reason


def test_a_lock_setting_change_runs_everything(ws):
    selection = locked(ws, python=">=3.14")
    assert selection.full and "requires-python" in selection.reason


def test_a_lock_bump_nothing_uses_selects_nothing(ws):
    assert locked(ws, orphan="2.0").tests == []


def test_a_lock_that_cannot_be_read_runs_everything(ws):
    ws.write("uv.lock", lock())
    ws.commit("lock")
    ws.write("uv.lock", lock() + "[[[\n")
    selection = select(ws.root, ws.commit())
    assert selection.full and "could not be read" in selection.reason


def test_another_manifest_change_runs_everything(ws):
    ws.write("packages/pytest.ini", "[pytest]\n")
    selection = select(ws.root, ws.commit())
    assert selection.full and "pytest.ini" in selection.reason


def test_a_conftest_outside_every_member_runs_everything(ws):
    ws.write("packages/conftest.py", "")
    selection = select(ws.root, ws.commit())
    assert selection.full and "packages/conftest.py" in selection.reason


def test_a_base_that_does_not_exist_runs_everything(ws):
    assert select(ws.root, "no-such-ref").full


def test_uncommitted_work_is_measured_against_head_staged_or_not(real_ws):
    ws = real_ws
    ws.write("packages/a/src/ws_a/core.py", "VALUE = 3\n")
    assert reached(ws) == BOTH


def test_an_untracked_test_file_is_reached(real_ws):
    ws = real_ws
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


def test_a_repo_with_no_commit_runs_everything(bare_ws):
    selection = select(bare_ws.root)
    assert selection.full and "rev-parse" in selection.reason


def test_importing_one_module_of_a_package_reaches_a_change_its_init_loads(real_ws):
    ws = real_ws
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
