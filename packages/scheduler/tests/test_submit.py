"""Design goal: what `run` refuses is refused before anything is sent, and what it submits is
what the job file says: the files staged, the env the script gets, one sbatch. The host is
conftest.py's FakeRemote: scripted answers, no process."""

from __future__ import annotations

import json

import pytest
from vibes_scheduler import collect, commands, environment

from .conftest import FakeRemote, KeepingRemote


def idle_host() -> KeepingRemote:
    """Answers the probe, holds no run of the job, queues nothing, takes the submit as job 42."""
    host = KeepingRemote()
    host.reply("mkdir -p").reply("SLURM_JOB", 0, "@@nojob\n").reply("/DONE 2>", 1)
    host.reply("echo up;", 0, "up\nFake GPU, 0 MiB, 1000 MiB\n100G\n")
    host.reply("perl -pi").reply("sbatch", 0, "42\n").reply("echo 42 >").reply(
        "|| echo missing"
    ).reply("; true")
    return host


def submit(world, **over: object) -> KeepingRemote:  # type: ignore[no-untyped-def]
    host = idle_host()
    c = world.ctx(world.job(uploads=[], **over), remote=host)
    assert commands.run(c, no_follow=True, skip_ladder="a fixture") == 0
    return host


def staged(host: KeepingRemote, name: str) -> str:
    return next(v for k, v in host.sent.items() if k.endswith(f"/{name}")).decode()


def refused(world, capsys, host: FakeRemote | None = None, **over: object) -> str:  # type: ignore[no-untyped-def]
    host = host or idle_host()
    with pytest.raises(SystemExit):
        commands.run(world.ctx(world.job(**over), remote=host), skip_ladder="a fixture")
    assert not any("cat >" in c or "sbatch" in c for c in host.calls)
    return capsys.readouterr().err


def test_a_submit_stages_the_run_and_queues_it_once(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = submit(world)
    assert "submitted Slurm job 42" in capsys.readouterr().out
    assert len([c for c in host.calls if "sbatch" in c]) == 1
    root = world.host_root
    assert f"{root}/runs/t1/out/part-1" in staged(host, "run.sh")  # pod paths rewritten
    assert staged(host, "OUTPUTS") == f"dir {root}/runs/t1/out\n"
    assert staged(host, "MODE") == "full\n"


def test_threads_are_capped_per_worker_unless_the_job_sets_them(world) -> None:  # type: ignore[no-untyped-def]
    box = {"gpus": 0, "cpus": 24, "mem_gb": 8}
    env = staged(submit(world, host=box, env={"WORKERS": "10"}), "job.env")
    for var in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
        assert f"export {var}=2\n" in env
    own = submit(world, host=box, env={"OMP_NUM_THREADS": "8", "WORKERS": "2"})
    assert "export OMP_NUM_THREADS=8\n" in staged(own, "job.env")


def test_a_verified_replica_is_an_env_path_and_a_missing_one_is_refused(world, capsys) -> None:  # type: ignore[no-untyped-def]
    env = staged(submit(world, assets={"corpus": "v1"}), "job.env")
    assert f"ASSET_CORPUS={world.host_root}/assets/corpus/v1" in env
    capsys.readouterr()
    host = idle_host().reply("corpus/v1/VERIFIED", 0, "missing corpus@v1\n")
    err = refused(world, capsys, host, uploads=[], assets={"corpus": "v1"})
    assert "no verified replica of corpus@v1" in err


def test_missing_inputs_are_named_before_the_submit(world, capsys) -> None:  # type: ignore[no-untyped-def]
    up = [{"paths": ["code", "person-dir"], "dest": "/workspace/job/code"}]
    assert "person-dir" in refused(world, capsys, uploads=up)
    host = idle_host().reply("merges.json", 0, "missing /r/merges.json\n")
    err = refused(world, capsys, host, uploads=[], requires=["/workspace/job/merges.json"])
    assert "the host lacks /r/merges.json" in err


def test_an_unstated_plan_warns_until_the_repo_requires_it(world, capsys) -> None:  # type: ignore[no-untyped-def]
    submit(world)
    assert "resource plan fields not stated" in capsys.readouterr().out
    path = world.repo_root / "scheduler.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), "requirePlan": True}))
    assert "resource plan is incomplete" in refused(world, capsys)


def test_results_relayed_past_drive_warn_until_the_repo_requires_drive(world, capsys) -> None:  # type: ignore[no-untyped-def]
    submit(world)
    assert "can file them on Drive" not in capsys.readouterr().out  # this host has no login
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["rclone_remote"] = "gdrive"
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    submit(world)
    assert "warning: its results are pulled through this machine" in capsys.readouterr().out
    path = world.repo_root / "scheduler.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), "requireDrive": True}))
    assert "add a `drive` section" in refused(world, capsys)
    submit(world, drive_reason="a probe: 2 KB of text")
    assert "Drive" not in capsys.readouterr().out


def test_a_private_git_build_needs_the_host_venv_and_a_key_in_the_agent(  # type: ignore[no-untyped-def]
    world, monkeypatch, capsys
) -> None:
    monkeypatch.setattr(environment, "local_agent_has_keys", lambda: False)
    for over, said in (
        ({}, "forwards your ssh agent"),
        ({"image": "img:1", "host": {"gpus": 0, "container": True}}, "needs the host venv"),
    ):
        host = idle_host().reply("SETUP_OK", 1)  # not built yet
        job = world.job(uploads=[], environment={"private_git": True}, **over)
        with pytest.raises(SystemExit):
            commands.run(world.ctx(job, remote=host), skip_ladder="a fixture")
        assert said in capsys.readouterr().err
        assert not any("sbatch" in c or "build.sh" in c for c in host.calls)


def test_resume_needs_finished_parts_or_a_self_resuming_script(world) -> None:  # type: ignore[no-untyped-def]
    def finished() -> KeepingRemote:
        host = idle_host()
        host.reply("/DONE 2>", 0, "1\n").reply("rm -f")
        return host

    host = finished()
    ends = world.job(uploads=[], checkpoint="end-only: nothing saved until the end, ticket x")
    with pytest.raises(SystemExit):
        commands.run(world.ctx(ends, remote=host), do_resume=True, skip_ladder="a fixture")
    assert not any("rm -f" in c for c in host.calls)
    host = finished()
    skips = world.job(uploads=[], checkpoint=None, self_resumes="it skips shards that hold DONE")
    c = world.ctx(skips, remote=host)
    assert commands.run(c, do_resume=True, no_follow=True, skip_ladder="a fixture") == 0
    assert any(f"rm -f {c.remote}/DONE" in x for x in host.calls)
    assert not any(".before-" in x for x in host.calls)  # its outputs stay


def test_a_page_never_pulled_is_said_and_is_not_success(world, capsys, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    nothing = lambda *a, **k: 0  # noqa: E731
    for name in ("pull_pages", "sync_outputs", "pull_top_files", "pull_dir"):
        monkeypatch.setattr(collect, name, nothing)
    monkeypatch.setattr(collect, "judge_run", lambda c: None)
    monkeypatch.setattr(collect, "unpulled_pages", lambda *a: ["layer"])
    monkeypatch.setattr(collect.retention, "clean_after_job", nothing)
    c = world.ctx(world.job(), remote=idle_host().reply("cp "))
    assert collect.pull_all(c, 0) == 1
    out = capsys.readouterr().out
    assert "never pulled" in out and "layer" in out
