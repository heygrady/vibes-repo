"""Design goal: a whole job runs through the launcher with no network, ssh, Slurm or GPU: upload,
submit, follow, verified pull, and the owner rules (checkpoint, held, plan, assets) refuse before
anything is submitted. The fake host is conftest.py's."""

from __future__ import annotations

import json

import pytest
from vibes_scheduler import commands
from vibes_scheduler.ssh import LocalShell


def test_a_job_runs_end_to_end_and_its_outputs_come_home_verified(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job())
    assert commands.run(c) == 0
    out = capsys.readouterr().out
    assert "submitted Slurm job 42" in out and "job finished with exit code 0" in out
    pulled = world.repo_root / ".local/work/gpu-host/t1"
    assert (pulled / "part-1" / "r.txt").read_text() == "result\n"
    assert (pulled / "part-1" / ".verified").exists()
    record = json.loads((pulled / "asset.json").read_text())
    assert record["lease"]["until"] and record["owner"].startswith("fixture,")
    run_dir = world.host_root / "runs" / "t1"
    assert (run_dir / "code" / "code" / "main.py").exists() or (
        run_dir / "code" / "main.py"
    ).exists()
    assert (run_dir / "DONE").read_text().strip() == "0"
    # a finished job only pulls again
    assert commands.run(world.ctx(world.job())) == 0
    assert "already finished" in capsys.readouterr().out


def test_status_stop_and_clean(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job())
    commands.run(c)
    listing = commands.status(world.repo(), remote=LocalShell())
    assert "t1: exit 0" in listing and "-- queue" in listing
    assert commands.stop(c) == 0
    assert commands.clean(c) == 0
    assert not (world.host_root / "runs" / "t1").exists()


def test_a_job_that_saves_nothing_is_refused_before_it_is_submitted(world) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job(checkpoint=None, max_hours=3))
    with pytest.raises(SystemExit):
        commands.run(c)
    assert not (world.host_root / "runs" / "t1" / "driver.sh").exists()


def test_a_held_job_is_refused(world, capsys) -> None:  # type: ignore[no-untyped-def]
    with pytest.raises(SystemExit):
        commands.run(world.ctx(world.job(authorization="HELD: waits for the owner")))
    assert "held, not authorized" in capsys.readouterr().err


def test_the_plan_is_a_warning_until_the_repo_requires_it(world, capsys) -> None:  # type: ignore[no-untyped-def]
    commands.run(world.ctx(world.job()))
    assert "resource plan fields not stated" in capsys.readouterr().out
    conf = json.loads((world.repo_root / "scheduler.json").read_text())
    (world.repo_root / "scheduler.json").write_text(json.dumps({**conf, "requirePlan": True}))
    with pytest.raises(SystemExit):
        commands.run(world.ctx(world.job("t2")))
    assert "resource plan is incomplete" in capsys.readouterr().err


def test_a_job_naming_an_unverified_replica_is_refused_and_a_verified_one_is_an_env_path(  # type: ignore[no-untyped-def]
    world, capsys
) -> None:
    job = world.job(assets={"corpus": "v1"})
    with pytest.raises(SystemExit):
        commands.run(world.ctx(job))
    assert "no verified replica of corpus@v1" in capsys.readouterr().err
    replica = world.host_root / "assets" / "corpus" / "v1"
    replica.mkdir(parents=True)
    (replica / "VERIFIED").write_text("now")
    assert commands.run(world.ctx(job)) == 0
    env = (world.host_root / "runs" / "t1" / "job.env").read_text()
    assert f"ASSET_CORPUS={replica}" in env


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
