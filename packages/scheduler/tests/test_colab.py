"""Design goal: a `"kind": "colab"` host runs the same job specs over `colab ssh --proxy-mode`,
provisions with fallback GPUs when a tier is at capacity, launches detached via PID (no Slurm),
builds `private_git` directly over `ssh -A`, and stops the Colab session on clean, or on stop only
when asked by name (`--release`)."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import ColabRemote, Ctx, Repo, colab, commands, environment

from .conftest import FakeRemote, World


def _add_colab_host(world: World, name: str = "colab-l4", **extra: Any) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"][name] = {
        "kind": "colab",
        "gpu": "L4",
        "fallback_gpus": ["T4"],
        "root": "/content/gpu-jobs",
        **extra,
    }
    path.write_text(json.dumps(data))


def test_session_name_is_deterministic_safe_and_bounded() -> None:
    host_scoped = colab.session_name("tecmo", "colab-a100")
    assert host_scoped == "vs-tecmo-colab-a100"
    short = colab.session_name("tecmo", "colab-l4", "Smoke_1")
    assert short == "vs-tecmo-colab-l4-smoke-1"
    long_a = colab.session_name("tecmo-super-bowl", "colab-a100", "very-long-job-name-alpha-12345")
    long_b = colab.session_name("tecmo-super-bowl", "colab-a100", "very-long-job-name-beta-12345")
    assert len(long_a) <= 48 and len(long_b) <= 48
    assert long_a != long_b
    assert long_a == colab.session_name(
        "tecmo-super-bowl", "colab-a100", "very-long-job-name-alpha-12345"
    )


def test_colab_remote_builds_proxy_command_and_forwards_agent() -> None:
    rem = ColabRemote("vs-demo-job")
    assert rem.max_streams == 1
    argv = rem.argv("echo hi")
    assert argv[0] == "ssh"
    assert "ProxyCommand=colab ssh --proxy-mode -s vs-demo-job" in argv
    assert "StrictHostKeyChecking=no" in argv
    assert "ControlMaster=auto" in argv
    assert f"ControlPath={colab.control_path('vs-demo-job')}" in argv
    assert "-A" not in argv
    assert argv[-2:] == ["root@colab", "echo hi"]
    forwarded = rem.argv("echo hi", forward_agent=True)
    assert "-A" in forwarded and "ControlMaster=no" in forwarded


def test_repo_loads_colab_host_without_ssh_field(tmp_path: Path) -> None:
    (tmp_path / "scheduler.json").write_text(json.dumps({"hosts": "hosts.json"}))
    (tmp_path / "hosts.json").write_text(
        json.dumps(
            {
                "default": "c1",
                "hosts": {
                    "c1": {
                        "kind": "colab",
                        "gpu": "A100",
                        "fallback_gpus": ["L4", "T4"],
                        "high_mem": True,
                        "auto_stop": False,
                    }
                },
            }
        )
    )
    host = Repo.load(tmp_path).host("c1")
    assert host.is_colab
    assert host.root == "/content/gpu-jobs"
    assert host.colab_gpu == "A100"
    assert host.colab_fallback_gpus == ("L4", "T4")
    assert host.colab_high_mem is True
    assert host.colab_auto_stop is False


def test_ensure_session_reuses_live_session(runner: Any) -> None:
    fake = runner(lambda argv, **kw: (0, "READY"))
    got = colab.ensure_session("vs-live", gpu="L4")
    assert got == "vs-live"
    assert fake.calls == [["colab", "status", "-s", "vs-live"], ["colab", "sessions"]]


def test_ensure_session_falls_back_when_primary_gpu_times_out(runner: Any) -> None:
    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[1] == "status":
            return 1, ""
        if "--gpu" in argv and "A100" in argv:
            raise subprocess.TimeoutExpired(argv, 90)
        return 0, "READY"

    fake = runner(answer)
    got = colab.ensure_session("vs-fb", gpu="A100", fallback_gpus=("L4",), high_mem=True)
    assert got == "vs-fb"
    assert ["colab", "new", "-s", "vs-fb", "--gpu", "A100", "--high-mem"] in fake.calls
    assert ["colab", "new", "-s", "vs-fb", "--gpu", "L4", "--high-mem"] in fake.calls


def test_ensure_session_retries_allocation_failure_until_ready(
    runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [0.0]
    sleeps: list[float] = []
    attempts = [0]

    def fake_sleep(dt: float) -> None:
        sleeps.append(dt)
        clock[0] += dt

    monkeypatch.setattr(colab.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(colab.time, "sleep", fake_sleep)

    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[1] in ("status", "sessions"):
            return 1, ""
        attempts[0] += 1
        clock[0] += 10.0
        if attempts[0] < 3:
            return 1, "503 capacity exhausted"
        return 0, "READY"

    runner(answer)
    got = colab.ensure_session("vs-retry", gpu="A100", timeout=180.0, retry_interval=30.0)
    assert got == "vs-retry"
    assert attempts[0] == 3
    assert sleeps == [30.0, 30.0]


def test_ensure_session_stops_retrying_when_budget_exhausted(
    runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = [0.0]

    def fake_sleep(dt: float) -> None:
        clock[0] += dt

    monkeypatch.setattr(colab.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(colab.time, "sleep", fake_sleep)

    attempts = [0]

    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[1] in ("status", "sessions"):
            return 1, ""
        attempts[0] += 1
        clock[0] += 40.0
        return 1, "503 capacity exhausted"

    runner(answer)
    with pytest.raises(SystemExit):
        colab.ensure_session("vs-exhaust", gpu="A100", timeout=100.0, retry_interval=30.0)
    assert attempts[0] == 2


HOLDER = "[vs-other-repo-colab-l4] gpu-l4-s-x | Hardware: L4 | Shape: Standard | Variant: GPU"


def test_a_second_session_is_refused_naming_the_live_one(
    runner: Any, capsys: pytest.CaptureFixture[str]
) -> None:
    asked: list[str] = []

    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        asked.append(argv[1])
        return (0, HOLDER) if argv[1] == "sessions" else (1, "")

    runner(answer)
    with pytest.raises(SystemExit):
        colab.ensure_session("vs-mine", gpu="L4", timeout=600)
    assert "vs-other-repo-colab-l4" in capsys.readouterr().err
    assert "new" not in asked


def test_a_holder_that_comes_back_ends_the_retries(
    runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(colab.time, "sleep", lambda s: None)
    lists = iter(["[colab] No active sessions found on server.", HOLDER])
    tries: list[str] = []

    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[1] == "sessions":
            return 0, next(lists)
        tries.append(argv[1])
        return 1, "Allocation refused"

    runner(answer)
    with pytest.raises(SystemExit):
        colab.ensure_session("vs-mine", gpu="L4", timeout=600)
    assert tries.count("new") == 1


def test_a_cpu_machine_is_not_reused_for_a_gpu_host(
    runner: Any, capsys: pytest.CaptureFixture[str]
) -> None:
    line = "[vs-mine] m-s-x | Hardware: CPU | Shape: Standard | Variant: DEFAULT"
    runner(lambda argv, **kw: (0, line))
    with pytest.raises(SystemExit):
        colab.ensure_session("vs-mine", gpu="L4")
    assert "colab stop -s vs-mine" in capsys.readouterr().err
    assert colab.ensure_session("vs-mine") == "vs-mine"  # a CPU host takes it


def test_its_own_session_and_an_unreadable_list_do_not_refuse(runner: Any) -> None:
    runner(lambda argv, **kw: (0, HOLDER))
    colab.refuse_second_session("vs-other-repo-colab-l4")
    runner(lambda argv, **kw: (1, HOLDER))
    colab.refuse_second_session("vs-mine")


def test_usage_status_reads_usage_and_sessions(runner: Any) -> None:
    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[1] == "usage":
            return 0, "Current balance: 1457.20 compute units"
        return 0, "[colab] No active sessions found on server."

    runner(answer)
    out = colab.usage_status("colab-l4")
    assert "1457.20 compute units" in out
    assert "No active sessions" in out


def test_detached_launch_state_stop_and_private_git_on_colab(world: World, runner: Any) -> None:
    _add_colab_host(world)
    job = world.job("cjob", environment={"private_git": True})
    fake = (
        FakeRemote()
        .reply("setsid bash driver.sh", 0, "9876\n")
        .reply("kill -0", 0, "RUNNING\n@@0\n")
        .reply("SETUP_OK", 0, "")
        .reply('kill "$p"', 0, "")
    )
    c = Ctx(world.repo(), job, host="colab-l4", remote=fake)
    assert c.conf.is_colab and c.colab_session
    assert c.asset_home == "/content/gpu-jobs/assets"
    pid = colab.launch_detached(c, {"gpus": 1, "cpus": 4, "mem_gb": 16})
    assert pid == "9876" and c.sess["colab_pid"] == "9876"
    assert any(f"cd {c.remote}; touch run.log; setsid bash driver.sh" in x for x in fake.calls)
    assert c.slurm_state() == "RUNNING"
    assert c.ghost() is None and c.health() is None
    assert commands.stop(c) == 0
    assert any("pkill -TERM" in x for x in fake.calls)

    # private_git on Colab runs build.sh directly over ssh -A (never sbatch)
    runner(lambda argv, **kw: (0, "256 SHA256:key"))

    class EnvRemote(FakeRemote):
        def __init__(self) -> None:
            super().__init__()
            self.built = False

        def run(
            self, command: str, timeout: float = 60, *, forward_agent: bool = False
        ) -> tuple[int, str]:
            self.calls.append(command)
            if "SETUP_OK" in command:
                return (0, "") if self.built else (1, "")
            if "timeout " in command:
                assert forward_agent is True
                assert "sbatch" not in command
                self.built = True
                return 0, ""
            return 0, ""

    fake_env = EnvRemote()
    c_env = Ctx(world.repo(), job, host="colab-l4", remote=fake_env)
    req = {"gpus": 1, "cpus": 4, "mem_gb": 16, "container": False}
    environment.build_environment(c_env, req, 1)
    assert any("build.sh" in call and "sbatch" not in call for call in fake_env.calls)


def test_ctx_uses_colab_remote_by_default(world: World, runner: Any) -> None:
    _add_colab_host(world)
    job_a = world.job("cdefault-smoke")
    job_b = world.job("cdefault-full")
    c = Ctx(world.repo(), job_a, host="colab-l4")
    c2 = Ctx(world.repo(), job_b, host="colab-l4")
    assert isinstance(c.sess.remote, ColabRemote)
    assert c.sess.remote.session == c.colab_session
    assert c.colab_session == c2.colab_session  # chained runs on one host share the VM

    def missing(argv: list[str], **kw: Any) -> Any:
        raise FileNotFoundError(argv[0])

    runner(missing)
    with pytest.raises(SystemExit):
        colab.ensure_session("vs-none", gpu="T4")


def test_colab_session_env_override(world: World, monkeypatch: pytest.MonkeyPatch) -> None:
    _add_colab_host(world)
    monkeypatch.setenv("VIBES_COLAB_SESSION", "vs-custom-live")
    c = Ctx(world.repo(), world.job("cenv"), host="colab-l4")
    assert c.colab_session == "vs-custom-live"


def test_stop_keeps_the_session_and_release_ends_it(
    world: World, runner: Any, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """2026-12-23: a `stop` to restart one job gave away an L4 that had taken a night to get."""
    _add_colab_host(world)
    states = iter(["RUNNING\n@@0\n", "RUNNING\n@@0\n", "RUNNING\n@@0\n", "@@0\n"])

    def ssh(argv: list[str], **kw: Any) -> Any:
        return (0, next(states) if "kill -0" in argv[-1] else "")

    calls = runner(ssh).calls
    monkeypatch.setattr("time.sleep", lambda s: None)
    c = Ctx(world.repo(), world.job("cjob"), host="colab-l4")
    assert commands.stop(c) == 0
    assert "keeps running" in capsys.readouterr().out
    assert not any(a[:2] == ["colab", "stop"] for a in calls)
    assert commands.stop(c, release=True) == 0
    assert ["colab", "stop", "-s", c.colab_session] in calls
