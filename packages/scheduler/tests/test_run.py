"""Design goal: a whole job runs through the launcher with no network, ssh, Slurm or GPU: upload,
submit, follow, verified pull, and the owner rules (checkpoint, held, plan, assets) refuse before
anything is submitted. The fake host is conftest.py's."""

from __future__ import annotations

import pytest
from vibes_scheduler import commands

from .conftest import FakeRemote


def idle_host() -> FakeRemote:
    """A host that answers the probe, holds no run of the job and queues nothing."""
    host = FakeRemote().reply("mkdir -p", 0).reply("SLURM_JOB", 0, "@@nojob\n")
    host.reply("/DONE 2>", 1, "").reply("echo up;", 0, "up\nFake GPU, 0 MiB, 1000 MiB\n100G\n")
    return host


def test_a_job_that_saves_nothing_is_refused_before_it_is_submitted(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = idle_host()
    with pytest.raises(SystemExit):
        commands.run(world.ctx(world.job(checkpoint=None, max_hours=3), remote=host))
    assert "saves nothing until it ends" in capsys.readouterr().err
    assert not any("sbatch" in c or "cat >" in c for c in host.calls)  # nothing sent or queued


def test_a_held_job_is_refused(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = idle_host()
    with pytest.raises(SystemExit):
        commands.run(world.ctx(world.job(authorization="HELD: waits for the owner"), remote=host))
    assert "held, not authorized" in capsys.readouterr().err
    assert not any("sbatch" in c or "cat >" in c for c in host.calls)


def test_a_yield_signal_is_touched_only_for_jobs_that_are_not_the_background_chunks(  # type: ignore[no-untyped-def]
    world,
) -> None:
    from vibes_scheduler.repo import YieldSignal

    c = world.ctx(world.job())
    seen: list[str] = []
    c.sh = lambda command, timeout=60: (seen.append(command), (0, ""))[1]  # type: ignore[method-assign]
    object.__setattr__(c.repo, "yield_signal", YieldSignal("bg-", "shared/bg"))
    commands.signal_yield(c)
    assert "touch" in seen[0] and "shared/bg/YIELD" in seen[0]
    seen.clear()
    c.name = "bg-chunk-1"
    commands.signal_yield(c)
    assert seen == []
