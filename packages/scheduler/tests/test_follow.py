"""The follower fails a job only when the job has really left the queue: a failed host read, or a
squeue that does not list a job Slurm accounting still has as active, keeps it followed."""

from __future__ import annotations

import pytest
from vibes_scheduler import commands
from vibes_scheduler.commands import GONE_POLLS, gone_verdict


def stub(world, name: str, body: str) -> None:  # type: ignore[no-untyped-def]
    path = world.bin / name
    path.write_text("#!/bin/bash\n" + body)
    path.chmod(0o755)


def with_job_id(world, ctx) -> None:  # type: ignore[no-untyped-def]
    run = world.host_root / "runs" / ctx.name
    run.mkdir(parents=True, exist_ok=True)
    (run / "SLURM_JOB").write_text("42\n")


def test_slurm_state_tells_not_queued_from_a_failed_read(world, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    assert ctx.slurm_state() == ""  # no job id on the host: not queued
    with_job_id(world, ctx)
    stub(world, "squeue", "echo 'RUNNING None'\n")
    assert ctx.slurm_state() == "RUNNING None"
    stub(world, "squeue", "exit 1\n")  # squeue no longer knows the id
    assert ctx.slurm_state() == ""
    monkeypatch.setattr(ctx, "sh", lambda *a, **k: (255, "ssh: connection reset"))
    assert ctx.slurm_state() is None


@pytest.mark.parametrize(
    ("sacct", "ended"),
    [
        ("echo RUNNING", False),
        ("echo 'CANCELLED by 0'", True),
        ("echo COMPLETED", True),
        ("true", None),
    ],
)
def test_slurm_ended_reads_accounting(world, sacct, ended) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    with_job_id(world, ctx)
    stub(world, "sacct", sacct + "\n")
    assert ctx.slurm_ended() is ended


def test_an_unlisted_job_is_gone_only_on_accounting_or_repeated_misses() -> None:
    assert gone_verdict(True, 0) == "gone"
    assert gone_verdict(False, 10) == "running"
    assert [gone_verdict(None, n) for n in range(GONE_POLLS)] == ["wait"] * (GONE_POLLS - 1) + [
        "gone"
    ]


def test_follow_rides_out_a_failed_read_and_a_squeue_blip(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    with_job_id(world, ctx)
    run = world.host_root / "runs" / ctx.name
    (run / "run.log").write_text("working\n")
    states = iter([None, "", "RUNNING None"])

    def state():  # type: ignore[no-untyped-def]
        s = next(states)
        if s == "RUNNING None":
            (run / "DONE").write_text("0\n")  # finishes after the blips
        return s

    monkeypatch.setattr(ctx, "slurm_state", state)
    monkeypatch.setattr(ctx, "slurm_ended", lambda: False)
    monkeypatch.setattr(commands.time, "sleep", lambda _s: None)
    monkeypatch.setattr(commands, "POLL_S", 0)
    monkeypatch.setattr(commands, "pull_finished", lambda _c: None)
    monkeypatch.setattr(commands, "sync_outputs", lambda *_a: None)
    assert commands.follow(ctx) == 0
    said = capsys.readouterr()
    out = said.out + said.err
    assert "left the queue without DONE" not in out
    assert "queue read failed; retrying" in out


def test_follow_fails_a_job_that_stays_unlisted(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    with_job_id(world, ctx)
    (world.host_root / "runs" / ctx.name / "run.log").write_text("working\n")
    monkeypatch.setattr(ctx, "slurm_state", lambda: "")
    monkeypatch.setattr(ctx, "slurm_ended", lambda: None)
    monkeypatch.setattr(commands.time, "sleep", lambda _s: None)
    assert commands.follow(ctx) == 1
    assert "left the queue without DONE" in capsys.readouterr().out
