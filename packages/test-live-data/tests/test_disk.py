"""The disk guard in an inner pytest run, configured as a consumer repo configures it."""

import pytest

WRITES = """
import io, os, tempfile
import pytest

def test_pure():
    assert io.BytesIO(b"x").read() == b"x"

def test_reads(pytestconfig):
    with open(pytestconfig.rootpath / "pyproject.toml") as f:
        f.read()

def test_tmp_path(tmp_path):
    pass

def test_tempfile():
    with tempfile.NamedTemporaryFile() as f:
        f.write(b"x")

def test_swallowed():
    try:
        open("left.txt", "w")
    except AssertionError:
        pass

@pytest.mark.disk_io
def test_marked(tmp_path):
    (tmp_path / "a").write_text("x")

@pytest.mark.slow
def test_slow(tmp_path):
    (tmp_path / "a").write_text("x")
"""

INI = """
[pytest]
markers = slow: slow
disk_guard = {on}
disk_baseline = disk-baseline.txt
"""


@pytest.fixture
def repo(pytester: pytest.Pytester, monkeypatch: pytest.MonkeyPatch) -> pytest.Pytester:
    monkeypatch.delenv("VIBES_TEST_DISK_GUARD", raising=False)
    monkeypatch.setenv("VIBES_TEST_PROCESS_GUARD", "0")
    # the RAM-temp plugin (Linux /dev/shm) would remove the outer run's folder at inner exit
    monkeypatch.setenv("VIBES_TEST_RAM", "0")
    pytester.makepyfile(test_writes=WRITES)
    pytester.makefile(".toml", pyproject="")
    return pytester


def test_off_by_default(repo: pytest.Pytester) -> None:
    repo.makeini(INI.format(on="false"))
    repo.runpytest_inprocess().assert_outcomes(passed=7)


def test_on_fails_writes_and_temp_folders_but_not_reads_or_exempt_tests(repo) -> None:
    repo.makeini(INI.format(on="true"))
    result = repo.runpytest_inprocess()
    # tempfile fails; tmp_path and slow (no escape hatch) error at setup on their tmp_path; a
    # swallowed write errors at teardown
    result.assert_outcomes(passed=4, failed=1, errors=3)
    result.stdout.fnmatch_lines(["*test_tmp_path*the tmp_path fixture*"])
    result.stdout.fnmatch_lines(["*swallowed*"])


def test_record_writes_the_baseline_then_on_passes_and_reports_fixes(repo, monkeypatch) -> None:
    repo.makeini(INI.format(on="true"))
    monkeypatch.setenv("VIBES_TEST_DISK_GUARD", "record")
    repo.runpytest_inprocess().assert_outcomes(passed=7)
    ids = (repo.path / "disk-baseline.txt").read_text().split()
    assert sorted(i.split("::")[1] for i in ids) == [
        "test_slow",
        "test_swallowed",
        "test_tempfile",
        "test_tmp_path",
    ]
    monkeypatch.delenv("VIBES_TEST_DISK_GUARD")
    (repo.path / "disk-baseline.txt").write_text("\n".join([*ids, "test_writes.py::test_pure"]))
    result = repo.runpytest_inprocess()
    result.assert_outcomes(passed=7)
    result.stdout.fnmatch_lines(["*remove from disk-baseline.txt: test_writes.py::test_pure"])


def test_disk_io_over_its_cap_is_a_usage_error(repo) -> None:
    repo.makeini(INI.format(on="true") + "disk_io_max = 0\n")
    result = repo.runpytest_inprocess()
    assert result.ret == pytest.ExitCode.USAGE_ERROR
    result.stderr.fnmatch_lines(["*1 tests are marked disk_io, over disk_io_max = 0*"])
