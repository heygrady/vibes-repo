"""The disk guard: a fast test writes no real file (docs/test-live-data.md).

Owner, 2026-12-13: "Consider that tests that write real files to a disk are silly tests that
likely should not exist at all." A guarded test fails when it asks for a real temp folder
(`tmp_path`, `tmp_path_factory`, `tmpdir`, `tmpdir_factory`) or opens a file for writing,
creates a folder, renames, removes or links a path (Python's own calls; a C library opening a
path itself is not seen). Exempt: tests marked `disk_io` (the rare test of a child process's
files, locks, links, permissions or atomic rename), capped by `disk_io_max` so the marker cannot
become a dumping ground, and tests using `pytester`. `slow` exempts nothing (owner, 2026-12-13:
a slow marker is an escape hatch that becomes a dumping ground).
pyfakefs replaces these calls while its `fs` fixture is active, so a quarantined test passes.

Off by default (`disk_guard = false`), because every repo starts with offenders: a repo opts in
by recording its baseline (`VIBES_TEST_DISK_GUARD=record` writes the failing test ids to
`disk_baseline`), then sets `disk_guard = true`; a baselined test that no longer touches the
disk is reported so it comes out of the file. `VIBES_TEST_DISK_GUARD=0` turns it off.
"""

from __future__ import annotations

import builtins
import io
import os
import shutil
from pathlib import Path

import pytest

from .processes import read_baseline

SWITCH = "disk_guard"
BASELINE = "disk_baseline"
ENV = "VIBES_TEST_DISK_GUARD"
_OFF = {"0", "false", "no", "off"}
_EXEMPT_MARKERS = ("disk_io",)  # not slow: owner 2026-12-13, slow is no escape hatch
MAX = "disk_io_max"
_EXEMPT_FIXTURES = ("pytester", "testdir")
_TEMP_FIXTURES = ("tmp_path", "tmp_path_factory", "tmpdir", "tmpdir_factory")
_WRITE_MODES = set("wax+")
_WRITE_FLAGS = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND | os.O_TRUNC
_PATH_CALLS = (
    (os, "mkdir", "os.mkdir"),
    (os, "makedirs", "os.makedirs"),
    (os, "rename", "os.rename"),
    (os, "replace", "os.replace"),
    (os, "remove", "os.remove"),
    (os, "unlink", "os.unlink"),
    (os, "rmdir", "os.rmdir"),
    (os, "symlink", "os.symlink"),
    (os, "link", "os.link"),
    (shutil, "rmtree", "shutil.rmtree"),
)


class DiskGuard:
    """The baseline, the running test, and what it touched."""

    def __init__(self, baseline: set[str], record: bool):
        self.baseline = baseline
        self.record = record
        self.test: str | None = None
        self.recording = False
        self.hits: list[str] = []
        self.baselined_seen: set[str] = set()
        self.touched: set[str] = set()

    def check(self, how: str) -> None:
        if self.test is None:
            return
        self.touched.add(self.test)
        if self.recording or self.record:
            return
        message = (
            f"{self.test} used the disk: {how}. A fast test writes no real file: pass the data, "
            "a stream (io.BytesIO) or an in-memory store, or use ':memory:'; a test of a child "
            "process's files, locks, links or permissions is @pytest.mark.disk_io "
            "(test-doctor skill, No file system in tests)."
        )
        self.hits.append(message)
        raise AssertionError(message)


_STACK: list[DiskGuard] = []
_INSTALLED = False


def _check(how: str) -> None:
    if _STACK:
        _STACK[-1].check(how)


def _writes(mode: object, flags: object = None) -> bool:
    if isinstance(flags, int):
        return bool(flags & _WRITE_FLAGS)
    return isinstance(mode, str) and bool(_WRITE_MODES & set(mode))


def _install() -> None:
    global _INSTALLED
    if _INSTALLED:
        return
    _INSTALLED = True
    real_open = builtins.open

    def guarded_open(file, mode="r", *args, **kwargs):
        if _STACK and _STACK[-1].test is not None and _writes(mode) and not isinstance(file, int):
            _check(f"open({str(file)!r}, {mode!r})")
        return real_open(file, mode, *args, **kwargs)

    setattr(builtins, "open", guarded_open)  # noqa: B010 (typed overloads)
    setattr(io, "open", guarded_open)  # noqa: B010
    real_os_open = os.open

    def guarded_os_open(path, flags, *args, **kwargs):
        if _STACK and _STACK[-1].test is not None and _writes(None, flags):
            _check(f"os.open({str(path)!r})")
        return real_os_open(path, flags, *args, **kwargs)

    setattr(os, "open", guarded_os_open)  # noqa: B010
    for module, name, label in _PATH_CALLS:
        original = getattr(module, name, None)
        if original is None:
            continue

        def guarded(path, *args, _original=original, _label=label, **kwargs):
            if _STACK and _STACK[-1].test is not None:
                _check(f"{_label}({str(path)!r})")
            return _original(path, *args, **kwargs)

        guarded.__name__ = name
        setattr(module, name, guarded)


def mode(config: pytest.Config) -> str | None:
    """'record', 'on', or None (off)."""
    env = os.environ.get(ENV, "").strip().lower()
    if env in _OFF:
        return None
    if env == "record":
        return "record"
    return "on" if config.getini(SWITCH) else None


def add_options(parser: pytest.Parser) -> None:
    parser.addini(SWITCH, "Fail fast tests that write real files", type="bool", default=False)
    parser.addini(BASELINE, "Test ids that still write real files (burning down)", default="")
    parser.addini(MAX, "Most tests allowed the disk_io marker (unset: no cap)", default="")


_KEY = pytest.StashKey[DiskGuard]()


def configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers", "disk_io: really needs the disk (child-process files, locks, links); rare"
    )
    how = mode(config)
    if how is None:
        return
    guard = DiskGuard(
        read_baseline(Path(config.rootpath), config.getini(BASELINE)), how == "record"
    )
    config.stash[_KEY] = guard
    _install()
    _STACK.append(guard)
    config.pluginmanager.register(DiskPlugin(guard), "vibes_test_disk")


def over_cap(config: pytest.Config, items: list[pytest.Item]) -> str | None:
    """A usage error when more tests carry disk_io than `disk_io_max` allows."""
    cap = str(config.getini(MAX)).strip()
    if not cap or mode(config) is None:
        return None
    marked = [i.nodeid for i in items if i.get_closest_marker("disk_io")]
    if len(marked) <= int(cap):
        return None
    return (
        f"{len(marked)} tests are marked disk_io, over disk_io_max = {cap}: make the file system "
        "disappear from the newest (test-doctor skill, No file system in tests) rather than "
        "raising the cap"
    )


def unconfigure(config: pytest.Config) -> None:
    guard = config.stash.get(_KEY, None)
    if guard is not None and guard in _STACK:
        _STACK.remove(guard)


def exempt(item: pytest.Item) -> bool:
    if any(item.get_closest_marker(m) for m in _EXEMPT_MARKERS):
        return True
    names = getattr(item, "fixturenames", ())
    return any(name in names for name in _EXEMPT_FIXTURES)


class DiskPlugin:
    """Guards a test from its setup to its teardown (fixtures included)."""

    def __init__(self, guard: DiskGuard):
        self.guard = guard

    def pytest_collection_modifyitems(self, config: pytest.Config, items: list[pytest.Item]):
        if problem := over_cap(config, items):
            raise pytest.UsageError(problem)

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
        names = getattr(item, "fixturenames", ())
        if used := [n for n in _TEMP_FIXTURES if n in names]:
            guard.check(f"the {used[0]} fixture")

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
        if hits and not item.stash.get(_FAILED, False) and report.passed:
            report.outcome = "failed"
            report.longrepr = "disk used (the error was swallowed): " + hits[0]
        return report

    def pytest_terminal_summary(self, terminalreporter, config: pytest.Config) -> None:
        guard = self.guard
        name = config.getini(BASELINE) or "disk-baseline.txt"
        if guard.record:
            path = Path(config.rootpath) / name
            kept = guard.baseline - guard.baselined_seen  # entries this run did not collect
            ids = sorted(kept | guard.touched)
            path.write_text("".join(f"{i}\n" for i in ids))
            terminalreporter.write_sep("-", f"disk: {len(ids)} test id(s) written to {name}")
            return
        fixed = sorted(guard.baselined_seen - guard.touched)
        if fixed:
            terminalreporter.write_sep(
                "-", f"disk: {len(fixed)} baselined test(s) no longer touch it"
            )
            for nodeid in fixed:
                terminalreporter.write_line(f"  remove from {name}: {nodeid}")


_FAILED = pytest.StashKey[bool]()
