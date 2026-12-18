"""Design goal: the live queue hooks read the trust ladder's next rung from the trust file (none
once the key is past untrusted, a burn-in for an open danger), and `queue status` reads the
Mac's state file alone."""

from __future__ import annotations

import pytest
from vibes_scheduler import queue_live, trust
from vibes_scheduler.queue_loop import QueueState


def ran(mode: str, exit: int = 0, verdict: str | None = "green") -> dict[str, object]:
    return {"run": f"q-{mode}", "mode": mode, "exit": exit, "verdict": verdict}


@pytest.mark.parametrize(
    ("runs", "wanted"),
    [
        ([], ["smoke", "burnin"]),
        ([ran("smoke")], ["burnin"]),
        ([ran("smoke", 1, None)], ["smoke", "burnin"]),
        ([ran("smoke"), ran("burnin")], []),
        ([ran("smoke"), ran("burnin"), ran("full", 0, "red")], ["burnin"]),
    ],
)
def test_the_ladder_rungs_come_from_the_trust_file(world, runs, wanted) -> None:  # type: ignore[no-untyped-def]
    q = {"items": "/srv/q.txt", "done": "/srv/pages", "left": "m:left", "chunk_hours": 0.1}
    live = queue_live.Live(world.repo(), world.job("q", queue=q), None, {})
    with trust.editing(world.repo().state) as data:
        data["keys"][live.full.trust_key] = {"spec": "jobs/q.json", "runs": runs}
    assert live.rungs() == wanted


def test_status_reads_the_state_file_alone(world, capsys) -> None:  # type: ignore[no-untyped-def]
    q = {"items": "/srv/q.txt", "done": "/srv/pages", "left": "m:left", "chunk_hours": 0.1}
    job = world.job("q", queue=q)
    st = QueueState("q", phase="chunks", failures=1, left=30, items=100, steps=4)
    st.save(world.repo().state)
    assert queue_live.status(world.repo(), job, {}) == 0
    out = capsys.readouterr().out
    assert "queue q: chunks; loop not running" in out and "left 30, done 70 of 100" in out
    assert "failures in a row 1 of 3; steps 4; trust untrusted" in out
