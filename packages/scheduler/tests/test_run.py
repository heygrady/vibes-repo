"""Design goal: a whole job runs through the launcher with no network, ssh, Slurm or GPU: upload,
submit, follow, verified pull, and the owner rules (checkpoint, held, plan, assets) refuse before
anything is submitted. The fake host is conftest.py's."""

from __future__ import annotations

import json
import shutil

import pytest
from vibes_scheduler import commands
from vibes_scheduler.ssh import LocalShell

from .conftest import FakeRemote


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


def test_a_run_script_that_fails_makes_the_slurm_job_fail_and_every_command_says_so(  # type: ignore[no-untyped-def]
    world, capsys
) -> None:
    (world.repo_root / "jobs" / "run.sh").write_text("exit 3\n")
    c = world.ctx(world.job())
    assert commands.run(c) == 3
    out = capsys.readouterr().out
    assert "FAILED: t1 exited with code 3" in out
    # the batch script itself exits with the code, so Slurm records FAILED, not COMPLETED
    import subprocess

    driver = world.host_root / "runs" / "t1" / "driver.sh"
    assert subprocess.run(["bash", str(driver)], capture_output=True).returncode == 3
    assert "FAILED exit 3" in commands.status(world.repo(), remote=LocalShell())
    assert commands.pull(world.ctx(world.job())) == 1
    assert "FAILED: t1 exited with code 3" in capsys.readouterr().out


def test_pull_fetches_declared_outputs_even_without_a_marker(world, capsys) -> None:  # type: ignore[no-untyped-def]
    """Job 572: `pull` said 0 new while out/layer sat on the host (no DONE inside it)."""
    (world.repo_root / "jobs" / "run.sh").write_text(
        "mkdir -p /workspace/job/out/layer && echo data > /workspace/job/out/layer/x.bin\n"
    )
    job = world.job(outputs=["layer"])
    c = world.ctx(job, host=None)
    c.sh = c.sh  # a normal context
    assert commands.run(c, no_follow=True) == 0
    commands.pull(world.ctx(job))
    pulled = world.repo_root / ".local/work/gpu-host/t1/layer"
    assert (pulled / "x.bin").read_text() == "data\n" and (pulled / ".verified").exists()
    capsys.readouterr()
    # a declared output the host lacks is a loud failure
    gone = world.job("t3", outputs=["nothing"])
    commands.run(world.ctx(gone), no_follow=True)
    assert commands.pull(world.ctx(gone)) == 1
    assert "declared output 'nothing'" in capsys.readouterr().out


def test_clean_trusts_the_host_sha_over_a_missing_record(world) -> None:  # type: ignore[no-untyped-def]
    """Finder chunks were pulled but the record said never pulled, and clean refused."""
    c = world.ctx(world.job())
    commands.run(c)
    (world.repo_root / ".local" / "state" / "host-box-t1.json").unlink()
    fresh = world.ctx(world.job())
    assert fresh.sess.get("synced") is None
    assert commands.clean(fresh) == 0  # the local copy matches the host's manifest: pulled
    # a run whose copy is absent still refuses
    commands.run(world.ctx(world.job("t2")), no_follow=True)
    import shutil

    shutil.rmtree(world.repo_root / ".local/work/gpu-host/t2", ignore_errors=True)
    with pytest.raises(SystemExit):
        commands.clean(world.ctx(world.job("t2")))


def test_threads_are_capped_per_worker_from_the_cpu_request(world) -> None:  # type: ignore[no-untyped-def]
    job = world.job(host={"gpus": 0, "cpus": 24, "mem_gb": 8}, env={"WORKERS": "10"})
    commands.run(world.ctx(job), no_follow=True)
    env = (world.host_root / "runs" / "t1" / "job.env").read_text()
    for var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
        assert f"export {var}=2\n" in env
    own = world.job("t2", env={"OMP_NUM_THREADS": "8", "WORKERS": "2"})
    commands.run(world.ctx(own), no_follow=True)
    assert "OMP_NUM_THREADS=8" in (world.host_root / "runs/t2/job.env").read_text()


def test_missing_inputs_are_named_before_anything_is_submitted(world, capsys) -> None:  # type: ignore[no-untyped-def]
    bad = world.job(uploads=[{"paths": ["code", "person-dir"], "dest": "/workspace/job/code"}])
    with pytest.raises(SystemExit):
        commands.run(world.ctx(bad))
    assert "person-dir" in capsys.readouterr().err
    assert not (world.host_root / "runs" / "t1" / "driver.sh").exists()
    needs = world.job(
        "t2", requires=["/workspace/job/code/code/main.py", "/workspace/job/school_merges.json"]
    )
    with pytest.raises(SystemExit):
        commands.run(world.ctx(needs))
    err = capsys.readouterr().err
    assert "school_merges.json" in err and "main.py" not in err
    assert not (world.host_root / "runs" / "t2" / "driver.sh").exists()


def page_job(world, body: str):  # type: ignore[no-untyped-def]
    (world.repo_root / "jobs" / "run.sh").write_text(
        f"mkdir -p /workspace/job/out/layer && echo {body} > /workspace/job/out/layer/x.bin "
        "&& echo '{}' > /workspace/job/out/layer/manifest.json\n"
    )
    return world.job(page_marker="manifest.json", page_depth=1)


def test_a_fresh_submit_after_a_hand_cleared_host_folder_pulls_the_new_pages(world) -> None:  # type: ignore[no-untyped-def]
    """2026-11-18: a smoke run's `pulled_pages` record kept the full run's `layer` from coming
    home, and the job reported success."""
    pulled = world.repo_root / ".local/work/gpu-host/t1/layer/x.bin"
    assert commands.run(world.ctx(page_job(world, "smoke"))) == 0
    assert pulled.read_text() == "smoke\n"
    shutil.rmtree(world.host_root / "runs" / "t1")  # cleared by hand rather than with --rerun
    assert commands.run(world.ctx(page_job(world, "full")), no_follow=True) == 0
    record = world.ctx(page_job(world, "full")).sess  # the fresh submit left no old pull record
    assert not record.get("pulled_pages") and not record.get("synced")
    assert commands.pull(world.ctx(page_job(world, "full"))) == 0
    assert pulled.read_text() == "full\n"


def test_a_page_folder_never_pulled_is_said_and_is_not_success(world, capsys, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    job = page_job(world, "full")
    monkeypatch.setattr(commands, "pull_pages", lambda *a: 0)
    monkeypatch.setattr(commands, "sync_outputs", lambda *a, **k: 0)
    assert commands.run(world.ctx(job)) == 1
    out = capsys.readouterr().out
    assert "never pulled" in out and "layer" in out


def test_resume_of_a_self_resuming_job_clears_done_and_keeps_its_outputs(world, capsys) -> None:  # type: ignore[no-untyped-def]
    job = world.job(checkpoint=None, self_resumes="the run script skips shards that hold DONE")
    assert commands.run(world.ctx(job)) == 0
    (world.host_root / "runs" / "t1" / "DONE").write_text("1\n")  # the time limit hit
    assert commands.run(world.ctx(job), do_resume=True) == 0
    out = capsys.readouterr().out
    assert "resuming over its finished parts" in out
    assert "set aside" not in out and "pull record is cleared" not in out
    assert not list((world.host_root).rglob("*.before-*"))
    assert (world.repo_root / ".local/work/gpu-host/t1/part-1/r.txt").exists()


def test_resume_without_self_resume_or_parts_is_still_refused(world) -> None:  # type: ignore[no-untyped-def]
    job = world.job(checkpoint="end-only: nothing saved until the end, ticket x")
    commands.run(world.ctx(job))
    with pytest.raises(SystemExit):
        commands.run(world.ctx(job), do_resume=True)


def test_a_verified_pull_leaves_a_marker_clean_trusts_after_records_expire(world) -> None:  # type: ignore[no-untyped-def]
    import shutil

    c = world.ctx(world.job())
    commands.run(c)
    run = world.host_root / "runs" / "t1"
    assert (run / "PULLED").is_file() and (run / "out" / "part-1" / "PULLED").is_file()
    (world.repo_root / ".local" / "state" / "host-box-t1.json").unlink()
    shutil.rmtree(world.repo_root / ".local/work/gpu-host/t1")  # the lease expired
    assert commands.clean(world.ctx(world.job())) == 0  # the host's marker is the proof
    assert not run.exists()
    # a marker no longer matching the folder's files proves nothing
    commands.run(world.ctx(world.job("t2")))
    shutil.rmtree(world.repo_root / ".local/work/gpu-host/t2")
    (world.repo_root / ".local" / "state" / "host-box-t2.json").unlink()
    (world.host_root / "runs/t2/out/part-1/r.txt").write_text("changed after the pull")
    with pytest.raises(SystemExit):
        commands.clean(world.ctx(world.job("t2")))


def test_the_run_folder_declares_where_its_outputs_live(world) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job())
    assert commands.run(c) == 0
    declared = (world.host_root / "runs" / "t1" / "OUTPUTS").read_text()
    assert declared == f"dir {c.job['outputs_dir']}\n"


def test_a_job_with_outputs_elsewhere_and_no_outputs_dir_runs_and_pulls_only_logs(  # type: ignore[no-untyped-def]
    world, capsys
) -> None:
    path = world.job(outputs_elsewhere="shared queue, own puller")
    body = json.loads(path.read_text())
    del body["outputs_dir"]
    path.write_text(json.dumps(body))
    c = world.ctx(path)
    assert commands.run(c) == 0
    assert commands.pull(c) == 0
    assert "Traceback" not in capsys.readouterr().out
    declared = (world.host_root / "runs" / "t1" / "OUTPUTS").read_text()
    assert declared.startswith("elsewhere: shared queue")
    assert (world.repo_root / ".local/work/gpu-host/t1/_logs").is_dir()
    assert commands.clean(c) == 0
