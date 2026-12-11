"""The follower fails a job only when the job has really left the queue: a failed host read, or a
squeue that does not list a job Slurm accounting still has as active, keeps it followed."""

from __future__ import annotations

from vibes_scheduler import commands


def stub(world, name: str, body: str) -> None:  # type: ignore[no-untyped-def]
    path = world.bin / name
    path.write_text("#!/bin/bash\n" + body)
    path.chmod(0o755)


def with_job_id(world, ctx) -> None:  # type: ignore[no-untyped-def]
    run = world.host_root / "runs" / ctx.name
    run.mkdir(parents=True, exist_ok=True)
    (run / "SLURM_JOB").write_text("42\n")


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
