"""The follower fails a job only when the job has really left the queue: a failed host read, or a
squeue that does not list a job Slurm accounting still has as active, keeps it followed; only a
watchdog (the queue loop's) may call a host gone, after LOST_POLLS failed reads in a row."""

from __future__ import annotations

import pytest
from vibes_scheduler import commands
from vibes_scheduler.commands import GONE_POLLS, gone_verdict

from .conftest import FakeRemote


def test_slurm_state_tells_not_queued_from_a_failed_read(world, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("SLURM_JOB", 0, "@@nojob\n")  # no job id on the host
    ctx = world.ctx(world.job(), remote=host)
    assert ctx.slurm_state() == ""  # not queued
    assert "squeue -h -j $j" in host.calls[-1] and f"{ctx.remote}/SLURM_JOB" in host.calls[-1]
    host.reply("SLURM_JOB", 0, "RUNNING None\n@@0\n")
    assert ctx.slurm_state() == "RUNNING None"
    host.reply("SLURM_JOB", 0, "@@1\n")  # squeue no longer knows the id
    assert ctx.slurm_state() == ""
    host.reply("SLURM_JOB", 255, "ssh: connection reset")
    assert ctx.slurm_state() is None
    host.reply("SLURM_JOB", 0, "")  # an answer without the end mark is a failed read
    assert ctx.slurm_state() is None


@pytest.mark.parametrize(
    ("sacct", "ended"),
    [
        ("RUNNING\n", False),
        ("CANCELLED by 0\n", True),
        ("COMPLETED\n", True),
        ("", None),
    ],
)
def test_slurm_ended_reads_accounting(world, sacct, ended) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("sacct", 0, sacct)
    ctx = world.ctx(world.job(), remote=host)
    assert ctx.slurm_ended() is ended
    assert "sacct -n -X -P -j $j -o State" in host.calls[-1]


def test_slurm_ended_is_unknown_when_the_host_cannot_be_read(world) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job(), remote=FakeRemote().reply("sacct", 255, "COMPLETED\n"))
    assert ctx.slurm_ended() is None


def test_an_unlisted_job_is_gone_only_on_accounting_or_repeated_misses() -> None:
    assert gone_verdict(True, 0) == "gone"
    assert gone_verdict(False, 10) == "running"
    assert [gone_verdict(None, n) for n in range(GONE_POLLS)] == ["wait"] * (GONE_POLLS - 1) + [
        "gone"
    ]


def follow_host(done: list[str]) -> FakeRemote:
    """A host whose run.log holds one line and whose DONE holds `done[0]` (empty: not yet)."""
    host = FakeRemote().reply("tail -n", 0, "working\n").reply("slurm.out", 0, "")
    host.reply("test -f", 1, "").reply("btime", 0, "")  # no ghost
    host.reply("wc -l <", 0, lambda: f"{done[0]}@@\n1\n")
    return host


def test_follow_rides_out_a_failed_read_and_a_squeue_blip(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    done = [""]
    ctx = world.ctx(world.job(), remote=follow_host(done))
    states = iter([None, "", "RUNNING None"])

    def state():  # type: ignore[no-untyped-def]
        s = next(states)
        if s == "RUNNING None":
            done[0] = "0\n"  # finishes after the blips
        return s

    monkeypatch.setattr(ctx, "slurm_state", state)
    monkeypatch.setattr(ctx, "slurm_ended", lambda: False)
    monkeypatch.setattr(ctx, "health", lambda: None)
    monkeypatch.setattr(commands.time, "sleep", lambda _s: None)
    monkeypatch.setattr(commands, "POLL_S", 0)
    monkeypatch.setattr(commands, "pull_finished", lambda _c: None)
    monkeypatch.setattr(commands, "sync_outputs", lambda *_a: None)
    assert commands.follow(ctx) == 0
    said = capsys.readouterr()
    out = said.out + said.err
    assert "left the queue without DONE" not in out
    assert "queue read failed; retrying" in out
    assert "| working" in out


def test_follow_fails_a_job_that_stays_unlisted(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job(), remote=follow_host([""]))
    monkeypatch.setattr(ctx, "slurm_state", lambda: "")
    monkeypatch.setattr(ctx, "slurm_ended", lambda: None)
    monkeypatch.setattr(commands.time, "sleep", lambda _s: None)
    assert commands.follow(ctx) == 1
    assert "left the queue without DONE" in capsys.readouterr().out


def test_health_warns_on_memory_swap_or_silence_and_stays_quiet_otherwise() -> None:
    from vibes_scheduler.health import GIB as g
    from vibes_scheduler.health import health_line

    fine, warn = health_line(
        {"mem": 4 * g, "peak": 5 * g, "max": 48 * g, "swap": 0, "idle": 60}, 30
    )
    assert not warn and fine.startswith("health: memory 4.0 of 48 GiB")
    for h in (
        {"mem": 46 * g, "peak": 46 * g, "max": 48 * g, "swap": 0, "idle": 0},
        {"mem": 20 * g, "peak": 20 * g, "max": 48 * g, "swap": g, "idle": 0},
        {"mem": 20 * g, "peak": 20 * g, "max": 0, "swap": 0, "idle": 31 * 60},
    ):
        text, warn = health_line(h, 30)
        assert warn and text.startswith("WARNING:") and "keeps running" in text


BOOT = 2_000_000_000


def test_follow_warns_once_about_a_ghost_and_keeps_following(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    host = follow_host([""]).reply("btime", 0, "ghost 42 t1\n")  # the host's ghost scan
    ctx = world.ctx(world.job(), remote=host)
    polls = iter(["RUNNING None", "RUNNING None", ""])
    monkeypatch.setattr(ctx, "slurm_state", lambda: next(polls))
    monkeypatch.setattr(ctx, "slurm_ended", lambda: True)
    monkeypatch.setattr(ctx, "health", lambda: None)
    monkeypatch.setattr(commands.time, "sleep", lambda _s: None)
    monkeypatch.setattr(commands, "pull_finished", lambda _c: None)
    monkeypatch.setattr(commands, "sync_outputs", lambda *_a: None)
    assert commands.follow(ctx) == 1
    out = capsys.readouterr().out
    assert out.count("GHOST") == 1 and "keeps following" in out


class Gone(commands.Watchdog):
    def __init__(self) -> None:
        self.asked = 0

    def lost(self) -> bool:
        self.asked += 1
        return True


def test_follow_gives_up_on_a_lost_host_only_when_the_watchdog_says_so(world, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(commands.time, "sleep", lambda s: None)
    host = FakeRemote().reply("DONE", 255, "")
    dog = Gone()
    assert commands.follow(world.ctx(world.job(), remote=host), dog) == commands.SESSION_LOST
    assert dog.asked == 1 and len(host.calls) == commands.LOST_POLLS


def test_health_reads_the_cgroup_answer_and_idle_is_never_negative(world) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("memory.current", 0, "mem 5 peak 6 max max swap 0 idle -1\n")
    c = world.ctx(world.job(), remote=host)
    assert c.health() == {"mem": 5, "peak": 6, "max": 0, "swap": 0, "idle": 0}
    host.reply("memory.current", 3)  # no job id or cgroup yet
    assert c.health() is None


def test_a_job_older_than_the_host_boot_is_a_ghost(world) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("SLURM_JOB", 0, "ghost 42 t1\n")
    c = world.ctx(world.job(), remote=host)
    assert "GHOST: Slurm job 42 (t1)" in (c.ghost() or "")
    host.reply("SLURM_JOB", 0, "")
    assert c.ghost() is None
