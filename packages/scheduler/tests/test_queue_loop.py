"""Design goal: the queue loop runs the trust ladder once and then full chunks until the VM counts
nothing left, keeps the declared mirror after every counted step, stops the session when done,
restarts a chunk after a refusal or a lost host, counts a green chunk that did nothing as a
failure, stops after max_failures in a row, and survives its own restart (the state file). The
world is stubbed: hooks for the ladder and the host, a fake Drive volume for the mirror."""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path

import pytest
from vibes_scheduler import follow, queue_loop
from vibes_scheduler.queue_loop import QueueState, Step, drive_queue, mirror_once
from vibes_scheduler.queue_spec import QueueSpec
from vibes_store import drive

Q = QueueSpec.of({"queue": {"items": "a", "done": "b", "left": "m:f", "max_failures": 3}})


class Stub:
    """Hooks that replay scripted steps; the ladder needs the rungs not yet run green."""

    def __init__(self, steps: list[Step], rungs: tuple[str, ...] = ("smoke", "burnin")) -> None:
        self.script, self.ladder = list(steps), list(rungs)
        self.modes: list[str] = []
        self.mirrors = self.stops = 0

    def rungs(self) -> list[str]:
        return list(self.ladder)

    def step(self, mode: str) -> Step:
        self.modes.append(mode)
        got = self.script.pop(0)
        if mode in self.ladder and not queue_loop.judge(got):
            self.ladder.remove(mode)
        return got

    def mirror(self) -> str | None:
        self.mirrors += 1
        return "in step"

    def stop_session(self) -> None:
        self.stops += 1

    def sleep(self, seconds: float) -> None:
        return None


def test_the_ladder_runs_once_then_chunks_until_nothing_is_left(tmp_path: Path) -> None:
    assert Q is not None
    h = Stub([Step("smoke", 0, 90, 80, 100), Step("burnin", 0, 80, 70, 100),
              Step("full", 0, 70, 20, 100), Step("full", 124, 20, None, 100),
              Step("full", 0, 0, None, 100)])  # fmt: skip
    st = QueueState("q-1")
    assert drive_queue(Q, st, h, tmp_path) == 0
    assert h.modes == ["smoke", "burnin", "full", "full", "full"]
    assert h.stops == 1 and h.mirrors == 5
    saved = QueueState.load(tmp_path, "q-1")
    got = (saved.phase, saved.left, saved.items, saved.steps, saved.failures)
    assert got == ("done", 0, 100, 5, 0)


def test_refusals_lost_hosts_and_idle_chunks_are_failures_and_three_in_a_row_stop(tmp_path) -> None:  # type: ignore[no-untyped-def]
    assert Q is not None
    h = Stub([Step("full", 1, why="refused"), Step("full", 0, 50, 40, 60),
              Step("full", follow.SESSION_LOST, why="the host was lost"),
              Step("full", 0, 40, 40, 60), Step("full", 3, 40, None, 60)], rungs=())  # fmt: skip
    st = QueueState("q-1")
    assert drive_queue(Q, st, h, tmp_path) == 1
    assert len(h.modes) == 5  # the green chunk in between reset the count
    assert st.phase == "stopped" and st.stopped == "3 failures in a row" and h.stops == 1
    assert h.mirrors == 3  # not after the refusal or the lost host: nothing was counted
    assert QueueState.load(tmp_path, "q-1").last["failure"] == "exit 3"


def test_a_restarted_loop_keeps_its_count_and_a_detach_leaves_the_run_going(tmp_path) -> None:  # type: ignore[no-untyped-def]
    assert Q is not None
    QueueState("q-1", failures=2, left=9).save(tmp_path)
    st = QueueState.load(tmp_path, "q-1")
    h = Stub([Step("full", 130)], rungs=())
    assert drive_queue(Q, st, h, tmp_path) == 130
    assert QueueState.load(tmp_path, "q-1").failures == 2  # a detach is not a failure
    h = Stub([Step("full", 2)], rungs=())
    assert drive_queue(Q, QueueState.load(tmp_path, "q-1"), h, tmp_path) == 1
    assert h.modes == ["full"]  # the third failure in a row, counted across the restart


@pytest.mark.parametrize(
    ("step", "why"),
    [
        (Step("full", 0, 10, 5), None),
        (Step("full", 124, 10, None), None),  # the bound: items finish by receipt
        (Step("full", 0, 10, 10), "no progress (10 left before, 10 after)"),
        (Step("smoke", 0, 10, 10), None),  # a ladder rung proves the spec, not throughput
        (Step("full", 2), "exit 2"),
    ],
)
def test_judge(step: Step, why: str | None) -> None:
    assert queue_loop.judge(step) == why


class FakeVolume(drive.MountVolume):
    """A Drive folder on disk standing in for rclone: copies are counted."""

    def __init__(self, root: Path) -> None:
        super().__init__(root)
        self.copies = 0

    def copy_out(self, rel: str, local: Path, files: Sequence[str] | None = None) -> None:
        self.copies += 1
        super().copy_out(rel, local, files)


def test_the_mirror_copies_only_when_out_of_step_and_never_deletes(tmp_path: Path) -> None:
    src = tmp_path / "drive"
    src.mkdir()
    (src / "g1.parquet").write_text("one")
    vol, target = FakeVolume(src), tmp_path / "archive" / "pages"
    assert mirror_once(vol, target).endswith("copied (0 only local)")
    (target / "old.parquet").write_text("kept")
    assert "in step (1 only local)" in mirror_once(vol, target) and vol.copies == 1
    (src / "g2.parquet").write_text("two")
    assert "copied (1 only local)" in mirror_once(vol, target) and vol.copies == 2
    assert (target / "g2.parquet").read_text() == "two" and (target / "old.parquet").exists()
    assert isinstance(vol.ls()[0], drive.Entry)


def test_a_failing_left_hook_is_said_not_raised(tmp_path, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    from vibes_scheduler import queue_host

    def broken(*a: object) -> list[str]:
        raise RuntimeError("exit 7")

    monkeypatch.setattr(queue_host, "left_items", broken)
    (tmp_path / "items.txt").write_text("a\n")
    env = {"QUEUE_DIR": str(tmp_path / "q"), "QUEUE_ITEMS": str(tmp_path / "items.txt"),
           "QUEUE_DONE": str(tmp_path / "done"), "QUEUE_LEFT_HOOK": "x"}  # fmt: skip
    assert queue_host.count("before", env) == 3
    assert "left hook failed" in capsys.readouterr().out
