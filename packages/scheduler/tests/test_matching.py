"""Design goal: a job meets a host only when what it needs is what the host declares, judged from
the files alone; every gap is named at once, an undeclared fact never refuses, a spec that uses no
new field behaves (and is trusted) as before, and `run` refuses before anything is sent or paid
for."""

from __future__ import annotations

import json
from typing import Any

import pytest
from vibes_scheduler import ColabRemote, Host, commands, spec_doctor
from vibes_scheduler.cli import main
from vibes_scheduler.driver import request
from vibes_scheduler.matching import facts, job_env, match, problem
from vibes_scheduler.trustkey import trust_key

from .conftest import FakeRemote, World
from .test_submit import idle_host, staged, submit

FACTS: dict[str, Any] = {"gpu_gib": 32, "ram_gib": 56}


def host(name: str = "h", /, **raw: Any) -> Host:
    return Host(name, "u@h", "/r", (), raw)


def job(box: dict[str, Any] | None = None, **over: Any) -> dict[str, Any]:
    return {"name": "j", "host": box or {}, **over}


def add_hosts(world: World, **hosts: dict[str, Any]) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"].update(hosts)
    path.write_text(json.dumps(data))


def test_a_kind_settles_the_facts_it_can_and_leaves_the_rest_unknown() -> None:
    bare = facts(host())
    assert bare.accelerator is bare.gpu_gib is bare.ram_gib is bare.cpus is None
    assert bare.endpoints is None and bare.spends is None and bare.containers is True
    assert facts(host(**FACTS)).accelerator == "cuda"
    colab = facts(host(kind="colab", gpu="L4"))
    assert (colab.accelerator, colab.containers, colab.spends) == ("cuda", False, True)
    assert facts(host(kind="colab")).accelerator == "none"  # `colab new` with no card: a CPU VM
    assert facts(host(kind="ssh")).containers is False
    said = facts(host(kind="ssh", accelerator="mps", containers=True, gpu_gib=18, spends=True))
    assert (said.accelerator, said.containers, said.spends) == ("mps", True, True)


@pytest.mark.parametrize(
    "raw", [{"accelerator": "tpu"}, {"ram_gib": "56"}, {"containers": "no"}, {"endpoints": ["x"]}]
)
def test_a_bad_host_fact_is_named(raw: dict[str, Any]) -> None:
    with pytest.raises(ValueError, match=next(iter(raw))):
        facts(host(**raw))


@pytest.mark.parametrize(
    ("spec", "says"),
    [
        (job({"gpu": "metal"}), "none, any, cuda"),
        (job({"gpu": "none", "gpus": 1}), "host.gpus is 1"),
        (job({"gpu": "any", "gpus": 0}), "host.gpus is 0"),
        (job({"gpu_gib": "lots"}), "host.gpu_gib"),
        (job({"gpu_gib": 0}), "host.gpu_gib"),
        (job({"gpus": 0, "gpu_gib": 6}), "no GPU"),
        (job({"endpoint": "http://x:1"}), "host.endpoint"),
        (job(not_on=["box"]), "not_on maps"),
        (job(not_on={"box": ""}), "not_on maps"),
        (job(not_on={"boxx": "typo"}), "boxx"),
    ],
)
def test_a_bad_need_is_refused_clearly(spec: dict[str, Any], says: str) -> None:
    assert says in (problem(spec, ["box"]) or "")


def test_good_needs_and_values_not_set_yet_pass() -> None:
    good = {"gpu": "any", "gpu_gib": 6.5, "endpoint": "qwen4"}
    assert problem(job(good, not_on={"box": "why", "colab": "why"}), ["box"]) is None
    unset = {"gpu": "${GPU}", "gpu_gib": "${GIB}", "endpoint": "${END}"}
    assert problem(job(unset), ["box"]) is None
    assert problem(job(), ["box"]) is None


def test_a_gpu_need_defaults_to_what_the_request_always_meant() -> None:
    mac = host(accelerator="mps")
    assert not match(job(), mac).fits  # no `gpus`: one CUDA card, as ever
    assert not match(job({"gpus": 1}), mac).fits
    assert match(job({"gpus": 0}), mac).fits
    assert match(job({"gpu": "any"}), mac).fits
    assert match(job({"gpu": "none"}), host(accelerator="none")).fits
    assert not match(job({"gpu": "any"}), host(accelerator="none")).fits


def test_an_unknown_fact_is_reported_and_never_refuses() -> None:
    m = match(job({"gpus": 1, "gpu_gib": 99, "mem_gb": 999, "cpus": 99, "endpoint": "q"}), host())
    assert m.fits
    assert m.unknown == ["accelerator", "gpu_gib", "ram_gib", "cpus", "endpoints (q)"]


def test_every_gap_is_reported() -> None:
    box = {"gpu_gib": 30, "container": "img", "endpoint": "qwen4"}
    pod = host("pod", kind="ssh", gpu_gib=24, ram_gib=62, endpoints={"muse": "http://x"})
    spec = job(box, plan={"memory_gib": 70}, drive={"writes": "x"}, not_on={"pod": "a", "ssh": "b"})
    text = "; ".join(match(spec, pod).gaps)
    for part in (
        "not_on pod: a", "not_on ssh: b", "host.gpu_gib is 30", "plan.memory_gib is 70",
        "host runs none", "no endpoint 'qwen4'", "no Drive login",
    ):  # fmt: skip
        assert part in text
    assert len(match(spec, pod).gaps) == 7


def test_an_unenforced_memory_request_is_a_note_and_the_planned_peak_is_the_limit() -> None:
    """football-scans' OCR asks 80 GB on a 52 GB Colab VM, peaks at 40 and runs daily."""
    ocr = job({"gpus": 1, "mem_gb": 80}, plan={"memory_gib": 40})
    l4 = match(ocr, host("l4", kind="colab", gpu="L4", ram_gib=52))
    assert l4.fits and "asks 80" in l4.notes[0]
    assert not match(ocr, host(**FACTS)).fits  # Slurm would refuse the request itself


def test_a_queue_on_drive_needs_a_mount() -> None:
    q = job({"gpus": 0}, queue={"items": "gdrive:q.txt", "done": "gdrive:pages"})
    assert "Drive mount" in match(q, host(rclone_remote="gdrive")).gaps[0]
    assert match(q, host(kind="colab")).fits


def test_run_refuses_a_misfit_before_anything_is_sent(world: World, capsys: Any) -> None:
    add_hosts(world, box={"ssh": "u@b", "root": "/r", "path": [], **FACTS})
    for box, says in (
        ({"gpu_gib": 40, "mem_gb": 60}, ("host.gpu_gib is 40", "host.mem_gb is 60")),
        ({"gpu": "metal"}, ("host.gpu is one of",)),
    ):
        remote = idle_host()
        with pytest.raises(SystemExit):
            commands.run(world.ctx(world.job(host=box), remote=remote), skip_ladder="a fixture")
        err = capsys.readouterr().err
        assert all(s in err for s in says)
        assert not any("cat >" in x or "sbatch" in x for x in remote.calls)


def test_a_container_job_is_refused_on_a_detached_host(world: World, capsys: Any) -> None:
    add_hosts(world, pod={"kind": "ssh", "ssh": "u@p", "root": "/r", "path": []})
    remote = idle_host().reply("/PID", 0, "@@0\n")
    c = world.ctx(world.job(host={"container": "img"}), host="pod", remote=remote)
    with pytest.raises(SystemExit):
        commands.run(c, skip_ladder="a fixture")
    assert "the host runs none" in capsys.readouterr().err
    assert not any("cat >" in x or "podman" in x for x in remote.calls)


def test_a_misfit_never_starts_a_colab_session(
    world: World, capsys: Any, runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("VIBES_COLAB_SESSION", raising=False)
    add_hosts(world, l4={"kind": "colab", "gpu": "L4", "gpu_gib": 24})
    started = runner(lambda argv, **kw: (0, b"")).calls
    c = world.ctx(world.job(host={"gpu_gib": 30}), host="l4")
    c.sess.remote = ColabRemote("s")
    with pytest.raises(SystemExit):
        commands.run(c)
    assert "host.gpu_gib is 30" in capsys.readouterr().err
    assert started == []


def test_the_job_is_told_where_it_runs(world: World) -> None:
    ends = {"qwen4": "http://127.0.0.1:8080"}
    add_hosts(
        world, box={"ssh": "u@b", "root": "/r", "path": [], **FACTS, "cpus": 4, "endpoints": ends}
    )
    box = {"gpus": 1, "cpus": 2, "mem_gb": 8, "endpoint": "qwen4"}
    sent = submit(world, host=box, env={"JOB_DEVICE": "cpu"})
    env = staged(sent, "job.env")
    for line in (
        "JOB_DIR=/r/runs/t1", "JOB_OUT_DIR=/r/runs/t1/out", "SCRATCH=/r/runs/t1/scratch",
        "JOB_GPU_GIB=32", "JOB_CPUS=2", "JOB_MEM_GB=8", "JOB_ENDPOINT=http://127.0.0.1:8080",
        "JOB_DEVICE=cpu",  # the job's own env wins
    ):  # fmt: skip
        assert f"export {line}\n" in env
    assert any("mkdir -p /r/runs/t1/scratch" in x for x in sent.calls)


def test_a_value_nobody_knows_is_left_out_and_a_cpu_job_gets_cpu() -> None:
    req = {"cpus": 24, "mem_gb": 80}
    bare = job_env(job({"gpus": 1, "endpoint": "q"}), host(kind="ssh"), "/r/runs/j", req)
    assert set(bare) == {"JOB_DIR", "SCRATCH", "JOB_LIB", "JOB_MODE", "JOB_CPUS", "JOB_MEM_GB"}
    small = job_env(job({"gpus": 0}), host(cpus=12, ram_gib=52), "/r/runs/j", req)
    assert (small["JOB_CPUS"], small["JOB_MEM_GB"]) == ("12", "52")  # never more than there is
    assert small["JOB_DEVICE"] == "cpu" and "JOB_GPU_GIB" not in small


def test_gpu_none_asks_for_no_card(world: World) -> None:
    assert request(job({"gpu": "none"}), world.repo_root, "x")["gpus"] == 0
    assert request(job(), world.repo_root, "x")["gpus"] == 1


def test_only_a_spec_that_uses_a_host_field_moves_its_trust_key(world: World) -> None:
    path = world.job()
    base = json.loads(path.read_text())

    def key(**over: Any) -> str:
        return trust_key(world.repo_root, path, {**base, **over})

    assert key() == "6029d4da2c00da62"  # as before the needs existed
    assert key(not_on={"box": "why"}) == key()
    assert key(host={**base["host"], "gpu": "none"}) != key()


def test_where_lists_every_host_with_no_connection(
    world: World, capsys: Any, runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    def never(*_: Any, **__: Any) -> Any:
        raise AssertionError("where made a connection")

    for call in ("run", "send"):
        monkeypatch.setattr(f"vibes_scheduler.ssh.Remote.{call}", never)
    monkeypatch.setattr(FakeRemote, "run", never)
    started = runner(never).calls
    add_hosts(
        world,
        l4={"kind": "colab", "gpu": "L4", "gpu_gib": 24},
        mac={"ssh": "u@m", "root": "/m", "path": [], "accelerator": "mps"},
    )
    path = world.job(host={"gpu": "cuda", "gpu_gib": "${GIB}"}, name="${N}")
    args = ["--repo", str(world.repo_root), "where", str(path)]
    assert main([*args, "--set", "GIB=16"]) == 0
    out = capsys.readouterr().out
    rows = {line.split()[0]: line for line in out.splitlines()[1:]}
    assert rows["HOST"].split() == ["HOST", "KIND", "TIER", "FITS", "WHY"]
    assert rows["box"].split()[:4] == ["box", "slurm", "?", "yes"]
    assert "unknown: accelerator, gpu_gib" in rows["box"]
    assert rows["l4"].split()[:4] == ["l4", "colab", "l4", "yes"] and "spends" in rows["l4"]
    assert rows["mac"].split()[:4] == ["mac", "slurm", "gpu", "no"]
    assert "the job needs CUDA, the host's accelerator is mps" in rows["mac"]
    assert main([*args, "--json"]) == 0  # an unset value is unknown, not an error
    rows = {r["host"]: r for r in json.loads(capsys.readouterr().out)["hosts"]}
    assert rows["mac"]["fits"] is False and "GIB" in rows["l4"]["unknown"][0]
    assert started == []


def test_where_reads_the_mode_and_fails_when_nothing_fits(world: World, capsys: Any) -> None:
    add_hosts(world, box={"ssh": "u@b", "root": "/r", "path": [], **FACTS})
    path = world.job(host={"gpu_gib": 40}, modes={"smoke": {"host": {"gpu_gib": 4}}})
    args = ["--repo", str(world.repo_root), "where", str(path)]
    assert main(args) == 1
    assert main([*args, "--mode", "smoke"]) == 0
    assert "box   slurm  ?     yes" in capsys.readouterr().out


def test_doctor_names_a_bad_need(world: World, capsys: Any) -> None:
    assert spec_doctor.doctor(world.repo(), [world.job(not_on={"moon": "far"})]) == 1
    assert "not_on names moon" in capsys.readouterr().out
