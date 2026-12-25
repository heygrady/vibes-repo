"""Design goal: a job names the smallest card that will do and a host names what it is; the job runs
where the host's tier is the same or higher (docs/portable-jobs.md). The tier settles the GPU, one
spec never says two different things about it, a spec without a tier behaves as before, and giving
a proven spec a tier keeps its trust."""

from __future__ import annotations

import json
from typing import Any

import pytest
from vibes_scheduler import Host, commands, tiers
from vibes_scheduler.booking import is_heavy
from vibes_scheduler.driver import request
from vibes_scheduler.local_host import Free, launch_problems
from vibes_scheduler.matching import facts, fitting, gpu_need, match, problem
from vibes_scheduler.spec import plan_problems
from vibes_scheduler.trustkey import behaviour_key, trust_key

from .conftest import World
from .test_submit import idle_host


def host(name: str = "h", /, **raw: Any) -> Host:
    return Host(name, "u@h", "/r", (), raw)


def job(**box: Any) -> dict[str, Any]:
    return {"name": "j", "host": box}


HOSTS = {
    "box": host("box", tier=5090, gpu_gib=32),  # a hosts file may hold the number
    "l4": host("l4", kind="colab", gpu="L4"),
    "g4": host("g4", kind="colab", gpu="G4"),
    "pod": host("pod", kind="ssh", tier="3090"),
    "mac": host("mac", kind="local"),
    "cpu": host("cpu", kind="colab"),
}


@pytest.mark.parametrize(
    ("tier", "fits"),
    [
        ("cpu", {"box", "l4", "g4", "pod", "mac", "cpu"}),
        ("gpu", {"box", "l4", "g4", "pod", "mac"}),
        ("l4", {"box", "l4", "g4", "pod"}),
        (3090, {"box", "g4", "pod"}),  # `numbers()` turns "3090" into a number
        ("5090", {"box", "g4"}),
        ("h100", {"g4"}),
    ],
)
def test_a_job_fits_its_tier_and_every_one_above(tier: Any, fits: set[str]) -> None:
    assert {n for n, h in HOSTS.items() if match(job(tier=tier), h).fits} == fits


def test_a_host_gets_its_tier_from_what_its_entry_already_says() -> None:
    assert [facts(h).tier for h in HOSTS.values()] == ["5090", "l4", "h100", "3090", "gpu", "cpu"]
    assert facts(host(kind="local", accelerator="none")).tier == "cpu"
    assert facts(host(gpu_gib=32)).tier is None  # memory alone does not say how fast it is
    assert facts(host(kind="colab", gpu="Z9")).tier is None
    # a session that may start on the lesser card promises only that one
    assert facts(host(kind="colab", gpu="L4", fallback_gpus=["T4"])).tier == "gpu"


@pytest.mark.parametrize(
    ("raw", "says"),
    [
        ({"tier": "4090"}, "is one of cpu, gpu"),
        ({"tier": "l4", "kind": "local"}, "accelerator is mps"),
        ({"tier": "5090", "gpu_gib": 24}, "promises 32 GB"),
        ({"tier": "gpu", "accelerator": "none"}, "accelerator is none"),
        ({"tier": "l4", "kind": "colab", "gpu": "L4", "fallback_gpus": ["T4"]}, "tier gpu"),
    ],
)
def test_a_host_cannot_claim_more_than_it_has(raw: dict[str, Any], says: str) -> None:
    with pytest.raises(ValueError, match=says):
        facts(host(**raw))


def test_an_undeclared_host_tier_is_unknown_and_its_memory_still_counts() -> None:
    m = match(job(tier="l4"), host(gpu_gib=32))
    assert m.fits and m.unknown == ["tier"]
    assert not match(job(tier="5090"), host(gpu_gib=24)).fits


def test_the_other_needs_refine_the_tier() -> None:
    big = host(tier="h100", gpu_gib=80)
    assert match(job(tier="h100", gpu_gib=80), big).fits
    assert not match(job(tier="h100", gpu_gib=90), big).fits
    assert not match({**job(tier="h100"), "not_on": {"h": "driver bug"}}, big).fits
    # a T4 is CUDA below the L4's rung: `gpu` narrowed to CUDA reaches it and leaves the Mac out
    small = job(tier="gpu", gpu="cuda", gpu_gib=12)
    assert match(small, host(kind="colab", gpu="T4", gpu_gib=16)).fits
    assert not match(small, HOSTS["mac"]).fits


@pytest.mark.parametrize(
    ("box", "says"),
    [
        ({"tier": "4090"}, "host.tier is one of"),
        ({"tier": "cpu", "gpu": "cuda"}, "host.gpu is cuda"),
        ({"tier": "cpu", "gpus": 1}, "host.gpus is 1"),
        ({"tier": "l4", "gpu": "any"}, "host.gpu is any"),
        ({"tier": "l4", "gpus": 0}, "host.gpus is 0"),
        ({"tier": "cpu", "gpu_gib": 6}, "no GPU"),
    ],
)
def test_two_answers_about_the_gpu_are_refused(box: dict[str, Any], says: str) -> None:
    assert says in (problem(job(**box), ["box"]) or "")


@pytest.mark.parametrize(
    "box", [{"tier": "cpu", "gpus": 0, "gpu": "none"}, {"tier": 3090, "gpus": 1, "gpu": "cuda"},
            {"tier": "gpu", "gpu": "cuda"}, {"tier": "${TIER}", "gpus": 0}]
)  # fmt: skip
def test_the_same_answer_twice_is_fine(box: dict[str, Any]) -> None:
    assert problem(job(**box), ["box"]) is None


def test_a_tier_alone_settles_the_request(world: World) -> None:
    assert request(job(tier="cpu"), world.repo_root, "x")["gpus"] == 0
    assert request(job(tier="l4"), world.repo_root, "x")["gpus"] == 1
    assert [gpu_need(job(tier=t)) for t in ("cpu", "gpu", "l4")] == ["none", "any", "cuda"]
    assert not is_heavy(job(tier="cpu")) and is_heavy(job(tier="l4"))
    assert "host.gpus" not in plan_problems(job(tier="cpu"))
    assert "host.gpus" in plan_problems(job())


def test_the_macs_gpu_memory_is_counted_with_its_ram() -> None:
    free = Free(memory_gib=12, swap_used_gib=0, disk_gib=100)
    spec = {**job(tier="gpu", gpu_gib=8), "plan": {"memory_gib": 4}}
    assert "plans 12 GiB" in launch_problems(spec, free, {})[0]


def test_giving_a_spec_a_tier_keeps_its_trust(world: World) -> None:
    path = world.job()
    base = json.loads(path.read_text())
    smoke = {"modes": {"smoke": {"host": {"cpus": 1}}}}
    for over in ({}, smoke):
        old = {**base, **over}
        new = json.loads(json.dumps(old))
        new["host"]["tier"] = "cpu"
        if over:
            new["modes"]["smoke"]["host"]["tier"] = "cpu"
        assert trust_key(world.repo_root, path, new) == trust_key(world.repo_root, path, old)
        path.write_text(json.dumps(old))
        before = behaviour_key(world.repo_root, path, old)
        path.write_text(json.dumps(new))
        assert behaviour_key(world.repo_root, path, new) == before


def add(world: World, **hosts: dict[str, Any]) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"].update(hosts)
    path.write_text(json.dumps(data))


def test_run_refuses_a_misfit_and_names_the_hosts_that_fit(world: World, capsys: Any) -> None:
    add(
        world,
        box={"ssh": "u@b", "root": "/r", "path": [], "tier": "l4"},
        big={"ssh": "u@c", "root": "/r", "path": [], "tier": "5090"},
        g4={"kind": "colab", "gpu": "G4"},
        broken={"kind": "nonsense"},
    )
    remote = idle_host()
    c = world.ctx(world.job(host={"tier": "3090"}), remote=remote)
    with pytest.raises(SystemExit):
        commands.run(c, skip_ladder="a fixture")
    err = capsys.readouterr().err
    assert "needs tier 3090, the host is l4" in err and "It fits: big, g4 " in err
    assert "nonsense" not in err  # a broken entry is not this job's problem
    assert not any("cat >" in x or "sbatch" in x for x in remote.calls)
    assert fitting(world.repo(), job(tier="h100", gpu_gib=400)) == ["g4"]  # its memory is unknown


def test_the_ladder_and_the_cards_agree() -> None:
    assert set(tiers.MEANING) == set(tiers.LADDER)
    for card, (tier, gib) in tiers.CARDS.items():
        assert gib >= tiers.FLOOR_GIB.get(tier, 0), card
