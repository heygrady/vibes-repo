"""The process guard in an inner pytest run, configured as a consumer repo configures it."""

import pytest

SPAWNS = """
import asyncio, os, subprocess, sys
import pytest

def test_run():
    subprocess.run([sys.executable, "-c", "pass"])

def test_check_output():
    from subprocess import check_output
    check_output([sys.executable, "-c", "pass"])

def test_system():
    os.system("true")

def test_posix_spawn():
    os.posix_spawn(sys.executable, [sys.executable, "-c", "pass"], dict(os.environ))

def test_asyncio():
    async def main():
        await asyncio.create_subprocess_exec(sys.executable, "-c", "pass")
    asyncio.run(main())

def test_swallowed():
    try:
        subprocess.run(["true"])
    except AssertionError:
        pass

@pytest.fixture
def server():
    subprocess.Popen(["true"]).wait()

def test_fixture(server):
    pass

@pytest.mark.slow
def test_slow():
    subprocess.run(["true"], check=True)

def test_pure():
    assert 1 + 1 == 2
"""


@pytest.fixture(autouse=True)
def _guard_on(monkeypatch):
    monkeypatch.delenv("VIBES_TEST_PROCESS_GUARD", raising=False)


def configure(pytester: pytest.Pytester, **ini: str) -> None:
    lines = "".join(f"{key} = {value}\n" for key, value in ini.items())
    pytester.makeini(f"[pytest]\nmarkers = slow: slow\n{lines}")


def outcomes(result: pytest.RunResult) -> dict[str, str]:
    out: dict[str, str] = {}
    for line in result.stdout.lines:
        for word in ("PASSED", "FAILED", "ERROR"):
            if line.startswith("test_") and f" {word}" in line:
                out.setdefault(line.split("::")[1].split()[0], word)
    return out


def test_a_fast_test_that_starts_a_process_fails_naming_the_call(pytester):
    configure(pytester)
    pytester.makepyfile(test_spawns=SPAWNS)
    result = pytester.runpytest_subprocess("-v")
    seen = outcomes(result)
    for name in ("test_run", "test_check_output", "test_system", "test_posix_spawn"):
        assert seen[name] == "FAILED", name
    assert seen["test_asyncio"] == "FAILED"
    assert seen["test_fixture"] == "ERROR"
    assert seen["test_slow"] == "PASSED"
    assert seen["test_pure"] == "PASSED"
    for line in (
        "*test_run started a process: subprocess.Popen(*python*",
        "*test_system started a process: os.system('true')*",
        "*test_posix_spawn started a process: os.posix_spawn(*",
        "*test_asyncio started a process: asyncio.create_subprocess_exec(*",
        "*inject the runner or spawner and pass a fake*",
    ):
        result.stdout.fnmatch_lines([line])  # each on its own: the failures print in any order


def test_a_swallowed_error_still_fails_the_test(pytester):
    configure(pytester)
    pytester.makepyfile(test_spawns=SPAWNS)
    result = pytester.runpytest_subprocess("-k", "swallowed")
    result.assert_outcomes(passed=1, errors=1)
    result.stdout.fnmatch_lines(["*process started (the error was swallowed)*"])


@pytest.mark.parametrize("how", ["ini", "env"])
def test_the_switch_turns_only_the_process_part_off(pytester, monkeypatch, how):
    pytester.mkdir("archive")
    (pytester.path / "archive" / "data.txt").write_text("live")
    if how == "ini":
        configure(pytester, process_guard="false", live_data_roots="archive")
    else:
        configure(pytester, live_data_roots="archive")
        monkeypatch.setenv("VIBES_TEST_PROCESS_GUARD", "0")
    pytester.makepyfile(
        """
        import subprocess
        from pathlib import Path

        def test_spawns():
            subprocess.run(["true"], check=True)

        def test_reads():
            Path("archive/data.txt").read_text()
        """
    )
    result = pytester.runpytest_subprocess()
    result.assert_outcomes(passed=1, failed=1)
    result.stdout.fnmatch_lines(["*must not read live data*"])


def test_a_baselined_test_runs_and_a_stale_entry_is_reported(pytester):
    configure(pytester, process_baseline="process-baseline.txt")
    pytester.makepyfile(
        test_base="""
        import subprocess

        def test_still_spawns():
            subprocess.run(["true"], check=True)

        def test_clean_now():
            pass
        """
    )
    (pytester.path / "process-baseline.txt").write_text(
        "# burning down\ntest_base.py::test_still_spawns\ntest_base.py::test_clean_now\n"
    )
    result = pytester.runpytest_subprocess()
    result.assert_outcomes(passed=2)
    result.stdout.fnmatch_lines(
        [
            "*processes: 1 baselined test(s) no longer start one*",
            "*remove from process-baseline.txt: test_base.py::test_clean_now",
        ]
    )
    result.stdout.no_fnmatch_line("*remove from*test_still_spawns*")


def test_a_test_using_pytester_runs_an_inner_session(pytester):
    configure(pytester)
    pytester.makepyfile(
        """
        def test_inner(pytester):
            pytester.makepyfile("def test_ok(): pass")
            pytester.runpytest_subprocess("-p", "pytester").assert_outcomes(passed=1)
        """
    )
    pytester.runpytest_subprocess("-p", "pytester").assert_outcomes(passed=1)
