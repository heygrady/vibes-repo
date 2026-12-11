"""The follower fails a job only when the job has really left the queue: a failed host read, or a
squeue that does not list a job Slurm accounting still has as active, keeps it followed."""

from __future__ import annotations

import pytest
from vibes_scheduler import commands
from vibes_scheduler.commands import GONE_POLLS, gone_verdict

from .conftest import FakeRemote


def stub(world, name: str, body: str) -> None:  # type: ignore[no-untyped-def]
    path = world.bin / name
    path.write_text("#!/bin/bash\n" + body)
    path.chmod(0o755)


def with_job_id(world, ctx) -> None:  # type: ignore[no-untyped-def]
    run = world.host_root / "runs" / ctx.name
    run.mkdir(parents=True, exist_ok=True)
    (run / "SLURM_JOB").write_text("42\n")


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


def test_health_reads_the_job_cgroup(world, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    assert ctx.health() is None  # no job id yet
    with_job_id(world, ctx)
    cg = world.host_root / "cgroup" / "x_slurmstepd.scope" / "job_42"
    cg.mkdir(parents=True)
    for name, value in {
        "memory.current": 5 << 30,
        "memory.peak": 6 << 30,
        "memory.max": 8 << 30,
    }.items():
        (cg / name).write_text(f"{value}\n")
    (world.host_root / "runs" / ctx.name / "run.log").write_text("working\n")
    from vibes_scheduler import host

    monkeypatch.setattr(host, "CGROUP_JOBS", str(world.host_root / "cgroup" / "*slurmstepd.scope"))
    h = ctx.health()
    assert h is not None and h["mem"] == 5 << 30 and h["max"] == 8 << 30 and h["swap"] == 0
    assert 0 <= h["idle"] < 60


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


def ghost_host(world, started: int) -> None:  # type: ignore[no-untyped-def]
    stub(world, "squeue", f"echo '42 t1 {started}'\n")
    stub(world, "awk", f"echo {BOOT}\n")  # the host's boot time, from /proc/stat


def test_a_running_job_older_than_the_host_boot_is_a_ghost(world) -> None:  # type: ignore[no-untyped-def]
    ctx = world.ctx(world.job())
    with_job_id(world, ctx)
    ghost_host(world, BOOT - 3000)
    assert "GHOST" in (ctx.ghost() or "")
    ghost_host(world, BOOT + 60)  # started after the boot: a live job
    assert ctx.ghost() is None
    stub(world, "squeue", "exit 0\n")  # not listed running
    assert ctx.ghost() is None


def test_status_flags_ghost_jobs_and_names_stop_and_resume(world) -> None:  # type: ignore[no-untyped-def]
    from vibes_scheduler.ssh import LocalShell

    ghost_host(world, BOOT - 3000)
    text = commands.status(world.repo(), remote=LocalShell())
    assert "GHOST: Slurm job 42 (t1)" in text and "stop" in text and "--resume" in text
    ghost_host(world, BOOT + 60)
    assert "GHOST" not in commands.status(world.repo(), remote=LocalShell())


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
