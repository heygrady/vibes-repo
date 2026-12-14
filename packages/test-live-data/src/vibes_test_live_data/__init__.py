"""A pytest plugin: fast tests never read live data nor start a process (docs/test-live-data.md).

The process guard is its own module (`processes`), on whenever the plugin is installed; the disk
guard (`disk`) is opt-in per repo with a recorded baseline.

Live data is what a repo declares in its pytest settings, `live_data_roots`: an archive drive, its
link, a live store. An autouse guard fails any test that opens, stats, lists or connects to a path
under one of them. A test that truly needs real data is marked `@pytest.mark.live_data` together
with `@pytest.mark.slow` (the slow tier is for rare, justified real-data tests). A repo adopting
the guard lists its current offenders in `live_data_baseline` (one test id a line): those run, are
recorded, and an entry that no longer touches live data is reported so it comes out of the file.

With no `live_data_roots` the plugin does nothing, so installing it changes no repo until it opts
in. The check is a prefix match on the absolute path (no realpath, which would itself touch the
archive), against roots computed once, so the cost per call is a few string operations.
"""

from __future__ import annotations

import builtins
import io
import os
import sqlite3
from pathlib import Path

import pytest

from . import disk, processes

ROOTS = "live_data_roots"
BASELINE = "live_data_baseline"
_TARGETS = (
    (builtins, "open", "open"),
    (io, "open", "open"),
    (os, "stat", "os.stat"),
    (os, "lstat", "os.lstat"),
    (os, "scandir", "os.scandir"),
    (os, "listdir", "os.listdir"),
    (sqlite3, "connect", "sqlite3.connect"),
)


class Guard:
    """The forbidden prefixes, the baseline, and what the running test touched."""

    def __init__(self, rootdir: Path, roots: list[str], baseline: set[str]):
        prefixes: set[str] = set()
        for root in roots:
            # `~` and `$VAR` expand, so a root can name a user cache (`~/.cache/huggingface`,
            # `$HF_HOME`); a root whose variable is unset names nothing and is skipped.
            root = os.path.expandvars(os.path.expanduser(root))
            if "$" in root:
                continue
            path = Path(root) if os.path.isabs(root) else rootdir / root
            prefixes.add(os.path.normpath(path))
            if path.is_symlink():
                prefixes.add(os.path.realpath(path))
        self.prefixes = tuple(sorted(prefixes))
        self.baseline = baseline
        self.test: str | None = None
        self.hits: list[str] = []
        self.recording = False
        self.cache: dict[str, bool] = {}
        self.baselined_seen: set[str] = set()
        self.baselined_touched: set[str] = set()

    def is_live(self, path: object) -> bool:
        if not isinstance(path, str | bytes | os.PathLike):
            return False  # a file descriptor or anything else that names no path
        p = os.fspath(path)
        if isinstance(p, bytes):
            p = os.fsdecode(p)
        relative = not os.path.isabs(p)
        hit = None if relative else self.cache.get(p)  # a relative path depends on the cwd
        if hit is None:
            absolute = os.path.normpath(os.path.join(os.getcwd(), p) if relative else p)
            hit = any(absolute == f or absolute.startswith(f + os.sep) for f in self.prefixes)
            if not relative and len(self.cache) < 50000:
                self.cache[p] = hit
        return hit

    def check(self, path: object, how: str) -> None:
        if self.test is None or not self.is_live(path):
            return
        assert isinstance(path, str | bytes | os.PathLike)
        if self.recording:
            self.baselined_touched.add(self.test)
            return
        message = (
            f"{self.test} called {how}({os.fspath(path)!r}): a fast test must not read live data "
            f"(under {', '.join(self.prefixes)}). Fake the reader at our side of the boundary or "
            "use a small fixture; a test that truly needs real data is @pytest.mark.slow and "
            "@pytest.mark.live_data."
        )
        self.hits.append(message)  # reported at teardown too, in case the code swallows errors
        raise AssertionError(message)


def _wrap(guard: Guard, module: object, name: str, label: str):
    original = getattr(module, name)

    def guarded(path, *args, **kwargs):
        guard.check(path, label)
        return original(path, *args, **kwargs)

    guarded.__name__ = name
    return guarded


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addini(ROOTS, "Paths fast tests must not read (archive, live store)", type="linelist")
    parser.addini(BASELINE, "File of test ids that still read live data (burning down)", default="")
    processes.add_options(parser)
    disk.add_options(parser)


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers", "live_data: reads live data (an archive, a live store); only allowed with slow"
    )
    processes.configure(config)
    disk.configure(config)
    roots = config.getini(ROOTS)
    if not roots:
        return
    rootdir = Path(config.rootpath)
    baseline: set[str] = set()
    if name := config.getini(BASELINE):
        path = rootdir / name
        if path.is_file():
            for line in path.read_text().splitlines():
                if line.strip() and not line.lstrip().startswith("#"):
                    baseline.add(line.strip())
    config.stash[_KEY] = Guard(rootdir, roots, baseline)


def pytest_unconfigure(config: pytest.Config) -> None:
    processes.unconfigure(config)
    disk.unconfigure(config)


_KEY = pytest.StashKey[Guard]()
_CALL_FAILED = pytest.StashKey[bool]()


@pytest.hookimpl(wrapper=True)
def pytest_runtest_makereport(item: pytest.Item, call: pytest.CallInfo):
    report = yield
    if call.when == "call":
        item.stash[_CALL_FAILED] = report.failed
    return report


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    for item in items:
        if item.get_closest_marker("live_data") and not item.get_closest_marker("slow"):
            raise pytest.UsageError(f"{item.nodeid}: live_data is only allowed together with slow")


@pytest.fixture(autouse=True)
def _no_live_data(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch):
    guard = request.config.stash.get(_KEY, None)
    if guard is None or request.node.get_closest_marker("live_data"):
        yield
        return
    for module, name, label in _TARGETS:
        monkeypatch.setattr(module, name, _wrap(guard, module, name, label))
    nodeid = request.node.nodeid
    guard.test = nodeid
    guard.hits = []
    guard.recording = nodeid in guard.baseline
    if guard.recording:
        guard.baselined_seen.add(nodeid)
    try:
        yield
    finally:
        guard.test = None
        guard.recording = False
    hits, guard.hits = guard.hits, []
    # A test that already failed (on the guard's error or another) is not failed twice; one that
    # passed although it touched live data swallowed the guard's error.
    if hits and not request.node.stash.get(_CALL_FAILED, False):
        pytest.fail("live data touched (the error was swallowed): " + hits[0], False)


def pytest_terminal_summary(terminalreporter, config: pytest.Config) -> None:
    guard = config.stash.get(_KEY, None)
    if guard is None or not guard.baseline:
        return
    fixed = sorted(guard.baselined_seen - guard.baselined_touched)
    if fixed:
        terminalreporter.write_sep(
            "-", f"live data: {len(fixed)} baselined test(s) no longer touch it"
        )
        for nodeid in fixed:
            terminalreporter.write_line(f"  remove from {config.getini(BASELINE)}: {nodeid}")
