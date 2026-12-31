"""Design goal: a `"kind": "ssh"` host (a plain machine, no Slurm: a rented pod) is reached by the
same `Remote` as a Slurm host, port included for ssh and rsync alike, and runs jobs with Colab's
detached process control: PID launch, `kill -0` state, a process-group stop that never touches
the machine, one job at a time, no Slurm read anywhere (env build, retention, yield, status)."""

from __future__ import annotations

import json
from typing import Any

import pytest
from vibes_scheduler import ColabRemote, Ctx, Remote, Repo, commands, detached, environment
from vibes_scheduler.retention import clean_uv_cache, list_runs
from vibes_scheduler.ssh import Session
from vibes_scheduler.status import status

from .conftest import FakeRemote, World

POD = {
    "kind": "ssh",
    "ssh": "root@10.0.0.9",
    "port": 6762,
    "root": "/workspace/gpu-jobs",
    "path": ["/usr/bin"],
}


def _add_pod(world: World, name: str = "pod", **extra: Any) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"][name] = {**POD, **extra}
    path.write_text(json.dumps(data))


def _yield_prefix(world: World, prefix: str = "bg-") -> None:
    path = world.repo_root / "scheduler.json"
    conf = json.loads(path.read_text())
    conf["yield"] = {"prefix": prefix, "shared": "shared/bg"}
    path.write_text(json.dumps(conf))


def test_ssh_host_carries_its_port_to_ssh_and_rsync(world: World) -> None:
    _add_pod(world)
    host = world.repo().host("pod")
    assert host.is_ssh and host.is_detached and not host.is_colab
    argv = host.remote().argv("echo hi")
    assert argv[0] == "ssh" and argv[-2:] == ["root@10.0.0.9", "echo hi"]
    assert argv[argv.index("-p") + 1] == "6762"
    assert "StrictHostKeyChecking=accept-new" in argv
    assert host.rsync_shell.startswith("ssh ") and "-p 6762" in host.rsync_shell
    box = world.repo().host("box")  # a Slurm host: no port, no accept-new, not detached
    assert not box.is_detached and "-p" not in box.remote().argv("x")
    assert "accept-new" not in box.rsync_shell


def test_unknown_host_kind_is_refused(world: World) -> None:
    _add_pod(world, kind="k8s")
    with pytest.raises(SystemExit):
        world.repo().host("pod")


def test_ctx_on_ssh_host_uses_plain_remote_and_root_assets(world: World) -> None:
    _add_pod(world)
    c = Ctx(world.repo(), world.job("pjob"), host="pod")
    assert type(c.sess.remote) is Remote and not isinstance(c.sess.remote, ColabRemote)
    assert c.colab_session is None
    assert "-p" in c.sess.remote.argv("x")
    assert c.asset_home == "/workspace/gpu-jobs/assets"  # not the Slurm machine's registry home
    assert c.ghost() is None and c.health() is None


def test_detached_launch_state_and_stop_never_stop_the_machine(world: World, runner: Any) -> None:
    _add_pod(world)
    calls = runner(lambda argv, **kw: (0, b"")).calls
    fake = (
        FakeRemote()
        .reply("setsid bash driver.sh", 0, "4242\n")
        .reply("kill -0", 0, "RUNNING\n@@0\n")
        .reply('kill "$p"', 0, "")
    )
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    assert detached.launch_detached(c, {"gpus": 1, "cpus": 4, "mem_gb": 16}) == "4242"
    assert c.sess["pid"] == "4242" and "colab_pid" not in c.sess.data
    assert c.slurm_state() == "RUNNING"
    assert commands.stop(c) == 0
    assert any('pkill -TERM -s "$p"' in x for x in fake.calls)  # the driver's whole session
    assert not any("scancel" in x or "squeue" in x for x in fake.calls)
    assert calls == []  # no local process: no `colab stop`, nothing that ends the pod


def test_stop_says_so_when_nothing_runs(world: World) -> None:
    _add_pod(world)
    fake = FakeRemote().reply("kill -0", 0, "@@0\n")
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    assert commands.stop(c) == 0
    assert not any("kill -TERM" in x for x in fake.calls)


def test_busy_host_refuses_a_second_job_and_names_it(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    _add_pod(world)
    fake = FakeRemote().reply("/PID; do", 0, "live other-job\n@@0\n")
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    with pytest.raises(SystemExit):
        detached.refuse_if_busy(c)
    assert "other-job is running" in capsys.readouterr().err


def test_own_run_and_yielding_background_runs_do_not_block(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    _add_pod(world)
    _yield_prefix(world)
    fake = FakeRemote().reply("/PID; do", 0, "live pjob\nlive bg-chunk\n@@0\n")
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    detached.refuse_if_busy(c)  # its own reattach and a background job: no refusal
    bg = Ctx(world.repo(), world.job("bg-next"), host="pod", remote=fake)
    with pytest.raises(SystemExit):  # a background job waits for any other
        detached.refuse_if_busy(bg)
    assert "bg-chunk" in capsys.readouterr().err


def test_unreadable_host_refuses_rather_than_guess(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    _add_pod(world)
    fake = FakeRemote().reply("/PID; do", 255, "")
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    with pytest.raises(SystemExit):
        detached.refuse_if_busy(c)
    assert "cannot read" in capsys.readouterr().err


def test_signal_yield_reads_live_runs_not_squeue(world: World) -> None:
    _add_pod(world)
    _yield_prefix(world)
    fake = (
        FakeRemote()
        .reply("/PID; do", 0, "live bg-chunk\n@@0\n")
        .reply("touch /workspace/gpu-jobs/shared/bg/YIELD", 0, "")
    )
    c = Ctx(world.repo(), world.job("pjob"), host="pod", remote=fake)
    commands.signal_yield(c)
    assert any("YIELD" in x for x in fake.calls)
    assert not any("squeue" in x for x in fake.calls)


def test_private_git_build_runs_directly_with_timeout(world: World, runner: Any) -> None:
    _add_pod(world)
    runner(lambda argv, **kw: (0, "256 SHA256:key"))
    built: list[bool] = []

    class EnvRemote(FakeRemote):
        def run(
            self, command: str, timeout: float = 60, *, forward_agent: bool = False
        ) -> tuple[int, str]:
            self.calls.append(command)
            if "SETUP_OK" in command:
                return (0, "") if built else (1, "")
            if "build.sh" in command:
                assert forward_agent and "timeout " in command and "sbatch" not in command
                built.append(True)
            return 0, ""

    fake = EnvRemote()
    c = Ctx(world.repo(), world.job("pjob", environment={"private_git": True}), "pod", remote=fake)
    environment.build_environment(c, {"gpus": 1, "cpus": 4, "mem_gb": 16, "container": False}, 1)
    assert built and not any("sbatch" in x for x in fake.calls)


def test_retention_and_uv_cache_never_read_squeue(world: World) -> None:
    _add_pod(world)
    fake = FakeRemote().reply("cd ", 0, "").reply("/PID; do", 0, "@@0\n").reply("uv cache", 0, "ok")
    sess = Session(world.repo().state, "probe", fake)
    assert list_runs(sess, "/workspace/gpu-jobs", ["/usr/bin"], 60, slurm=False) == []
    assert clean_uv_cache(world.repo(), "pod", fake) == 0
    assert any("uv cache clean" in x for x in fake.calls)
    assert not any("squeue" in x for x in fake.calls)


def test_status_lists_live_drivers_in_place_of_the_queue(world: World) -> None:
    _add_pod(world)
    fake = FakeRemote().reply("free -g", 0, "tier=pod\n-- queue\n-- runs\n")
    out = status(world.repo(), "pod", fake)
    assert "-- queue" in out
    assert "squeue" not in fake.calls[0] and "/PID; do" in fake.calls[0]
    assert "nvidia-smi" not in fake.calls[0]


def test_repo_loads_ssh_host_from_scheduler_json(world: World) -> None:
    _add_pod(world, port="22022")
    host = Repo.load(world.repo_root).host("pod")
    assert host.port == 22022 and host.root == "/workspace/gpu-jobs"
