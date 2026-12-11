"""The process guard: a fast test starts no real child process (docs/test-live-data.md).

On whenever the plugin is installed. The process-starting calls are patched once per session
(not per test); while a guarded test runs (setup, call and teardown), each raises an
`AssertionError` naming the test and the call. Exempt: tests marked `slow` (the slow tier is the
skip tier, burning down) and tests that use `pytester` (a plugin's own tests run an inner pytest).
A repo adopting it lists current offenders in `process_baseline`; `process_guard = false` in the
pytest settings or `VIBES_TEST_PROCESS_GUARD=0` in the environment turns just this part off.
"""

from __future__ import annotations

import asyncio
import os
import subprocess
from pathlib import Path

import pytest

SWITCH = "process_guard"
BASELINE = "process_baseline"
ENV = "VIBES_TEST_PROCESS_GUARD"
_OFF = {"0", "false", "no", "off"}
_EXEMPT_FIXTURES = ("pytester", "testdir")
_OS_CALLS = (
    "system",
    "posix_spawn",
    "posix_spawnp",
    "fork",
    "forkpty",
    "execv",
    "execve",
    "execl",
    "execle",
    "execlp",
    "execlpe",
    "execvp",
    "execvpe",
)


class ProcessGuard:
    """The baseline and what the running test started."""

    def __init__(self, baseline: set[str]):
        self.baseline = baseline
        self.test: str | None = None
        self.recording = False
        self.hits: list[str] = []
        self.baselined_seen: set[str] = set()
        self.baselined_spawned: set[str] = set()

    def check(self, how: str) -> None:
        if self.test is None:
            return
        if self.recording:
            self.baselined_spawned.add(self.test)
            return
        message = (
            f"{self.test} started a process: {how}. A fast test starts no real process: inject "
            "the runner or spawner and pass a fake, or make it a command; a test that truly needs "
            "one is @pytest.mark.slow."
        )
        self.hits.append(message)  # reported at teardown too, in case the code swallows errors
        raise AssertionError(message)


# The patch is process-wide and installed once; an inline inner session (pytester.runpytest)
# pushes its own guard and pops it at unconfigure.
_STACK: list[ProcessGuard] = []
_INSTALLED = False


def _current() -> ProcessGuard | None:
    return _STACK[-1] if _STACK else None


def _describe(args: object) -> str:
    text = " ".join(map(str, args)) if isinstance(args, list | tuple) else str(args)
    return text if len(text) <= 120 else text[:117] + "..."


def _check(how: str) -> None:
    if (guard := _current()) is not None:
        guard.check(how)


def _wrap(module: object, name: str, label: str, show_args: bool = True) -> None:
    original = getattr(module, name, None)
    if original is None:
        return

    def guarded(*args, **kwargs):
        shown = _describe(args[0]) if show_args and args else ""
        _check(f"{label}({shown!r})" if shown else f"{label}()")
        return original(*args, **kwargs)

    guarded.__name__ = name
    setattr(module, name, guarded)


def _install() -> None:
    global _INSTALLED
    if _INSTALLED:
        return
    _INSTALLED = True
    # Popen's one launcher covers run, call, check_output, os.popen and asyncio's transports,
    # however the caller imported them.
    execute_child = getattr(subprocess.Popen, "_execute_child")  # noqa: B009 (private)

    def _execute_child(self, args, *rest, **kwargs):
        _check(f"subprocess.Popen({_describe(args)!r})")
        return execute_child(self, args, *rest, **kwargs)

    setattr(subprocess.Popen, "_execute_child", _execute_child)  # noqa: B010 (private)
    for name in _OS_CALLS:
        _wrap(os, name, f"os.{name}", show_args=name != "fork" and name != "forkpty")
    for name in ("create_subprocess_exec", "create_subprocess_shell"):
        _wrap(asyncio, name, f"asyncio.{name}")
    try:
        import multiprocessing.util as mp_util
    except ImportError:  # pragma: no cover - a Python without multiprocessing
        return
    _wrap(mp_util, "spawnv_passfds", "multiprocessing (spawn)")


def enabled(config: pytest.Config) -> bool:
    if os.environ.get(ENV, "").strip().lower() in _OFF:
        return False
    return bool(config.getini(SWITCH))


def add_options(parser: pytest.Parser) -> None:
    parser.addini(SWITCH, "Fail fast tests that start a real process", type="bool", default=True)
    parser.addini(BASELINE, "Test ids that still start processes (burning down)", default="")


def read_baseline(rootdir: Path, name: str) -> set[str]:
    ids: set[str] = set()
    if name and (path := rootdir / name).is_file():
        for line in path.read_text().splitlines():
            if line.strip() and not line.lstrip().startswith("#"):
                ids.add(line.strip())
    return ids


_KEY = pytest.StashKey[ProcessGuard]()


def configure(config: pytest.Config) -> None:
    if not enabled(config):
        return
    guard = ProcessGuard(read_baseline(Path(config.rootpath), config.getini(BASELINE)))
    config.stash[_KEY] = guard
    _install()
    _STACK.append(guard)
    config.pluginmanager.register(ProcessPlugin(guard), "vibes_test_processes")


def unconfigure(config: pytest.Config) -> None:
    guard = config.stash.get(_KEY, None)
    if guard is not None and guard in _STACK:
        _STACK.remove(guard)


def exempt(item: pytest.Item) -> bool:
    if item.get_closest_marker("slow"):
        return True
    names = getattr(item, "fixturenames", ())
    return any(name in names for name in _EXEMPT_FIXTURES)


class ProcessPlugin:
    """Marks the running test from its setup to its teardown, so fixtures are guarded too."""

    def __init__(self, guard: ProcessGuard):
        self.guard = guard

    @pytest.hookimpl(tryfirst=True)
    def pytest_runtest_setup(self, item: pytest.Item) -> None:
        guard = self.guard
        guard.hits = []
        if exempt(item):
            guard.test = None
            return
        guard.test = item.nodeid
        guard.recording = item.nodeid in guard.baseline
        if guard.recording:
            guard.baselined_seen.add(item.nodeid)

    @pytest.hookimpl(wrapper=True)
    def pytest_runtest_makereport(self, item: pytest.Item, call: pytest.CallInfo):
        report = yield
        if call.when != "teardown":
            if report.failed:
                item.stash[_FAILED] = True
            return report
        guard = self.guard
        hits, guard.hits = guard.hits, []
        guard.test = None
        guard.recording = False
        # A test that passed although it started a process swallowed the guard's error.
        if hits and not item.stash.get(_FAILED, False) and report.passed:
            report.outcome = "failed"
            report.longrepr = "process started (the error was swallowed): " + hits[0]
        return report

    def pytest_terminal_summary(self, terminalreporter, config: pytest.Config) -> None:
        fixed = sorted(self.guard.baselined_seen - self.guard.baselined_spawned)
        if not fixed:
            return
        terminalreporter.write_sep(
            "-", f"processes: {len(fixed)} baselined test(s) no longer start one"
        )
        for nodeid in fixed:
            terminalreporter.write_line(f"  remove from {config.getini(BASELINE)}: {nodeid}")


_FAILED = pytest.StashKey[bool]()
