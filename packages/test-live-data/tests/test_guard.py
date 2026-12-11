"""The guard in an inner pytest run, configured as a consumer repo configures it."""

import pytest

READS = """
from pathlib import Path

def test_reads():
    assert Path("archive/data.txt").read_text() == "live"
"""


@pytest.fixture
def repo(pytester: pytest.Pytester) -> pytest.Pytester:
    (pytester.path / "archive").mkdir()
    (pytester.path / "archive" / "data.txt").write_text("live")
    return pytester


def configure(pytester: pytest.Pytester, **ini: str) -> None:
    lines = "".join(f"{key} = {value}\n" for key, value in ini.items())
    pytester.makeini(f"[pytest]\nmarkers = slow: slow\n{lines}")


def test_without_roots_the_plugin_does_nothing(repo):
    configure(repo)
    repo.makepyfile(READS)
    repo.runpytest_subprocess().assert_outcomes(passed=1)


def test_a_fast_test_reading_a_root_fails_and_names_the_path(repo):
    configure(repo, live_data_roots="archive")
    repo.makepyfile(READS)
    result = repo.runpytest_subprocess()
    result.assert_outcomes(failed=1)
    result.stdout.fnmatch_lines(["*called open(*archive/data.txt*must not read live data*"])


def test_a_swallowed_error_still_fails_the_test(repo):
    configure(repo, live_data_roots="archive")
    repo.makepyfile(
        """
        import os

        def test_checks():
            try:
                os.stat("archive/data.txt")
            except AssertionError:
                pass
        """
    )
    result = repo.runpytest_subprocess()
    # The call passed, so pytest reports the guard's failure at teardown: the run is still red.
    result.assert_outcomes(passed=1, errors=1)
    result.stdout.fnmatch_lines(["*live data touched (the error was swallowed)*"])


def test_live_data_runs_only_together_with_slow(repo):
    configure(repo, live_data_roots="archive")
    repo.makepyfile(
        """
        import pytest
        from pathlib import Path

        @pytest.mark.slow
        @pytest.mark.live_data
        def test_reads():
            assert Path("archive/data.txt").read_text() == "live"
        """
    )
    repo.runpytest_subprocess().assert_outcomes(passed=1)
    repo.makepyfile(
        """
        import pytest

        @pytest.mark.live_data
        def test_reads():
            pass
        """
    )
    result = repo.runpytest_subprocess()
    assert result.ret == pytest.ExitCode.USAGE_ERROR
    result.stderr.fnmatch_lines(["*live_data is only allowed together with slow*"])


def test_a_baselined_test_runs_and_a_fixed_one_is_reported(repo):
    configure(repo, live_data_roots="archive", live_data_baseline="baseline.txt")
    repo.makepyfile(test_mod=READS + "\n\ndef test_clean():\n    assert True\n")
    (repo.path / "baseline.txt").write_text(
        "# still reading live data\ntest_mod.py::test_reads\ntest_mod.py::test_clean\n"
    )
    result = repo.runpytest_subprocess()
    result.assert_outcomes(passed=2)
    result.stdout.fnmatch_lines(
        [
            "*1 baselined test(s) no longer touch it*",
            "*remove from baseline.txt: test_mod.py::test_clean",
        ]
    )
    assert "test_mod.py::test_reads" not in result.stdout.str().split("no longer touch it")[1]


def test_a_root_that_is_a_link_guards_its_target_too(repo, tmp_path_factory):
    target = tmp_path_factory.mktemp("drive")
    (target / "data.txt").write_text("live")
    (repo.path / "drive").symlink_to(target)
    configure(repo, live_data_roots="drive")
    repo.makepyfile(
        f"""
        from pathlib import Path

        def test_reads_the_target():
            Path({str(target / "data.txt")!r}).read_text()
        """
    )
    repo.runpytest_subprocess().assert_outcomes(failed=1)


def test_a_root_may_name_an_env_var_and_an_unset_one_is_skipped(repo, monkeypatch):
    monkeypatch.setenv("LIVE_ROOT", str(repo.path / "archive"))
    monkeypatch.delenv("UNSET_ROOT", raising=False)
    configure(repo, live_data_roots="$UNSET_ROOT/x\n    $LIVE_ROOT")
    repo.makepyfile(READS)
    repo.runpytest_subprocess().assert_outcomes(failed=1)


def test_a_root_may_start_with_the_home_folder(repo, monkeypatch):
    monkeypatch.setenv("HOME", str(repo.path))
    configure(repo, live_data_roots="~/archive")
    repo.makepyfile(READS)
    repo.runpytest_subprocess().assert_outcomes(failed=1)
