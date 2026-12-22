"""A proven spec needs one clean run on each new kind of host, never a second burn-in."""

from __future__ import annotations

import json
from typing import Any

import pytest
from vibes_scheduler import trust, trust_place

from .conftest import FakeRemote, World


def run(mode: str, host: str | None, **over: Any) -> dict[str, Any]:
    return {"run": f"r-{mode}", "host": host, "mode": mode, "exit": 0, "verdict": "green", **over}


LADDER = [run("smoke", "box"), run("burnin", "box")]


def world_with(world: World, runs: list[dict[str, Any]], **job: Any) -> Any:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["box"]["gpu_gib"] = 32
    data["hosts"] |= {
        "mac": {"kind": "local"},
        "l4": {"kind": "colab", "gpu": "L4"},
        "a100": {"kind": "colab", "gpu": "A100"},
    }
    path.write_text(json.dumps(data))
    spec = world.job(modes={"smoke": {"env": {"N": "1"}}}, **job)
    key = trust.key_for(world.repo_root, spec, {})
    state = world.repo().state
    state.mkdir(parents=True, exist_ok=True)
    record = {"keys": {key: {"spec": "jobs/t1.json", "runs": runs}}}
    (state / trust.TRUST_FILE).write_text(json.dumps(record))
    return lambda host: world.ctx(spec, host, remote=FakeRemote())


def refused(c: Any, capsys: pytest.CaptureFixture[str]) -> str | None:
    try:
        trust.gate(c, None)
    except SystemExit:
        return capsys.readouterr().err
    return None


def test_a_new_kind_of_host_needs_a_smoke_and_only_that(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    on = world_with(world, LADDER)
    assert refused(on("box"), capsys) is None
    said = str(refused(on("mac"), capsys))
    assert "local/mps" in said and "--mode smoke" in said and "no second burn-in" in said
    on = world_with(world, [*LADDER, run("smoke", "mac")])
    assert refused(on("mac"), capsys) is None


def test_two_colab_gpus_are_one_place(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    on = world_with(world, [*LADDER, run("smoke", "l4")])
    assert refused(on("a100"), capsys) is None


@pytest.mark.parametrize("host", [None, "a-host-since-removed"])
def test_a_record_that_does_not_say_where_counts_for_the_default_host(
    world: World, capsys: pytest.CaptureFixture[str], host: str | None
) -> None:
    on = world_with(world, [run("smoke", host), run("burnin", host)])
    assert refused(on("box"), capsys) is None
    assert refused(on("mac"), capsys)


def test_a_failed_or_red_run_there_proves_nothing(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    on = world_with(world, [*LADDER, run("smoke", "mac", exit=1)])
    assert refused(on("mac"), capsys)
    assert not trust_place.clean(run("full", "mac", verdict="red"))


def test_a_job_outside_the_ladder_is_not_asked(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    on = world_with(world, LADDER, ladder=False, ladder_reason="a snapshot")
    assert refused(on("mac"), capsys) is None


def test_the_place_is_recorded_so_a_renamed_host_keeps_it(world: World) -> None:
    on = world_with(world, LADDER)
    c = on("mac")
    trust.submitted(c, None)
    runs = trust.key_runs(c.repo.state, c.trust_key)
    assert runs[-1]["place"] == "local/mps"
    assert trust_place.of_run(c.repo, {**runs[-1], "host": "renamed"}) == "local/mps"


def test_an_accelerator_nobody_stated_is_not_held_against_a_run() -> None:
    assert trust_place.same("ssh/?", "ssh/cuda")
    assert not trust_place.same("slurm/cuda", "colab/cuda")


def test_a_new_run_of_a_drive_job_keeps_its_trust(world: World) -> None:
    drive = {"writes": "sizes", "run": "${RUN:-1}"}
    job = world.job(name="sizes-${RUN:-1}", drive=drive)
    keys = {trust.key_for(world.repo_root, job, v) for v in ({}, {"RUN": "2"})}
    assert len(keys) == 1
    other = world.job(name="widths-${RUN:-1}", drive=drive)
    assert trust.key_for(world.repo_root, other, {}) not in keys
    plain = world.job(name="sizes-${RUN:-1}")
    keys = {trust.key_for(world.repo_root, plain, v) for v in ({}, {"RUN": "2"})}
    assert len(keys) == 2  # as before: a job with no `drive` section is keyed by its whole name
