"""docs/cache.md, "Commands beside each other": work on one folder does not hold up work on
another, work on the same folder waits, and nothing one command does undoes the other's."""

from __future__ import annotations

import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
from vibes_store import cache as vc
from vibes_store.cache_base import CacheBusy
from vibes_store.cache_fetch import missing

from .test_cache import Rig, fake_tar, write


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    return Rig(tmp_path.resolve())


def other_command_at(rig: Rig, verb: str, act: Callable[[], object]) -> None:
    """Run `act` once, as another command would, while `rig.cache` is inside its next `verb`."""
    waiting = [act]

    def run(argv: list[str], **kw: Any) -> subprocess.CompletedProcess[bytes]:
        if argv[1] == verb and waiting:
            waiting.pop()()
        return rig.drive(argv, **kw)

    rig.cache = vc.Cache(
        rig.repo, run=run, now=lambda: rig.clock, opened=lambda: rig.opened,
        say=lambda _: None, tar=fake_tar,
    )  # fmt: skip


def test_two_fetches_run_side_by_side_and_both_are_recorded(rig: Rig) -> None:
    write(rig.drive.root, {"set/a/1": "one", "set/b/1": "two"})
    second = rig.cache
    other_command_at(rig, "copy", lambda: vc.fetch(second, ".archive/set/b"))
    vc.fetch(rig.cache, ".archive/set/a")
    assert (rig.repo / ".archive/set/a/1").read_text() == "one"
    assert (rig.repo / ".archive/set/b/1").read_text() == "two"
    assert {i.key for i in vc.status(rig.cache).items} == {"set/a", "set/b"}
    assert missing(rig.cache, ".archive/set") is not None  # nobody fetched it whole


def test_filing_one_folder_keeps_what_a_fetch_recorded_meanwhile(rig: Rig) -> None:
    write(rig.drive.root, {"models/m/w": "weights"})
    write(rig.repo / ".archive", {"runs/r/out": "mine"})
    second = rig.cache
    other_command_at(rig, "copy", lambda: vc.fetch(second, ".archive/models/m"))
    vc.file(rig.cache, ".archive/runs/r")
    assert {i.key for i in vc.status(rig.cache).items} == {"models/m", "runs/r"}


def test_a_folder_fetched_while_we_looked_is_not_fetched_again(rig: Rig) -> None:
    write(rig.drive.root, {"set/a/1": "one"})
    second = rig.cache
    other_command_at(rig, "lsjson", lambda: vc.fetch(second, ".archive/set"))
    vc.fetch(rig.cache, ".archive/set/a")
    assert rig.drive.verbs.count("copy") == 1
    assert [i.key for i in vc.status(rig.cache).items] == ["set"]


def test_only_a_folder_above_or_below_is_busy(rig: Rig) -> None:
    def busy(key: str) -> bool:
        try:
            with rig.cache.unit(key, wait=False):
                return False
        except CacheBusy:
            return True

    with rig.cache.unit("set/a") as waited:
        assert not waited
        assert [k for k in ("set", "set/a", "set/a/x", "set/b", "other") if busy(k)] == [
            "set", "set/a", "set/a/x",
        ]  # fmt: skip
    assert not busy("set")


def test_evict_passes_over_a_folder_another_command_has(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.drive.root, {"a/1": "x", "b/1": "y"})
    for name in ("a", "b"):
        vc.fetch(rig.cache, f".archive/{name}")
    rig.clock += 24 * 3600
    with rig.cache.unit("a"):
        out = vc.evict(rig.cache)
    assert [i.key for i in out.removed] == ["b"]
    assert out.kept == [("a", ".archive/a: another command has it")]


def test_downloads_running_together_leave_the_free_space_together(rig: Rig) -> None:
    with rig.cache.scratch() as one, rig.cache.scratch() as two:
        assert rig.cache.reserve(one, 700) == 0
        assert rig.cache.reserve(two, 50) == 700
    with rig.cache.scratch() as later:
        assert rig.cache.reserve(later, 1) == 0


def test_a_killed_commands_download_is_cleared_and_a_live_ones_is_not(rig: Rig) -> None:
    work = rig.cache.state_dir / "work"
    write(work, {"99999999-dead/unit/1": "half"})
    with rig.cache.scratch() as mine, rig.cache.scratch():
        assert mine.is_dir() and not (work / "99999999-dead").exists()
