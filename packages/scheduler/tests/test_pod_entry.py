"""Design goal: a RunPod entry says what may be rented and for how much, and only this run's own yes
to a price books it (docs/runpod.md)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import commands, pod_entry, runpod_api
from vibes_scheduler.matching import facts, match

from .conftest import World
from .pod_fakes import (
    ENTRY,
    FakeRunpod,
    edit_entry,
    pod_machine,
    record,
    rent_from_a_fake,
    run,
)


@pytest.fixture
def runpod(world: World, monkeypatch: pytest.MonkeyPatch) -> FakeRunpod:
    return rent_from_a_fake(world, monkeypatch)


# --- the entry -----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("over", "says"),
    [
        ({"gpu": ""}, "`gpu`"),
        ({"image": None}, "`image`"),
        ({"disk_gib": 0}, "`disk_gib`"),
        ({"max_usd_per_hour": None}, "`max_usd_per_hour`"),
        ({"max_rental_hours": "6"}, "`max_rental_hours`"),
        ({"cloud": "cheap"}, "`cloud`"),
        ({"api_key": "x"}, "from the environment"),
        ({"book": 0.5}, "run --book"),
        ({"ssh": "root@1.2.3.4"}, "from the booked pod"),
    ],
)
def test_an_entry_says_what_may_be_rented_and_nothing_secret(
    tmp_path: Path, over: dict[str, Any], says: str
) -> None:
    with pytest.raises(ValueError, match=says):
        pod_entry.place(tmp_path, "pod", {**ENTRY, **over})


def test_a_pod_host_is_judged_from_its_entry(world: World, runpod: FakeRunpod) -> None:
    conf = world.repo().host("pod")
    assert conf.is_runpod and conf.is_ssh and conf.is_detached
    assert conf.ssh.endswith(".invalid")  # nothing is booked: no address that could answer
    have = facts(conf)
    assert (have.tier, have.gpu_gib, have.spends, have.containers) == ("3090", 24, True, False)

    def gaps(**over: Any) -> str:
        return "; ".join(match({"name": "j", "host": {"tier": "3090"}, **over}, conf).gaps)

    assert gaps(max_hours=5) == ""
    assert "rental" in gaps(max_hours=6)  # no time left to set up and to file
    assert "plan.disk_gib" in gaps(plan={"disk_gib": 200})


# --- a yes to a price ----------------------------------------------------------------------------


def test_without_a_yes_the_price_is_printed_and_nothing_is_booked(
    world: World, runpod: FakeRunpod, capsys: Any
) -> None:
    with pytest.raises(SystemExit):
        run(world, book=None)
    out, err = capsys.readouterr()
    assert "$0.50 an hour" in out and "at most $3.08" in out
    assert "--book 0.50" in err
    assert runpod.booked == [] and record(world) == {}


@pytest.mark.parametrize(
    ("price", "book", "says"),
    [(0.55, 0.5, "over the $0.50 that --book agrees to"), (0.7, 9.0, "max_usd_per_hour")],
)
def test_a_price_over_either_limit_books_nothing(
    world: World, runpod: FakeRunpod, capsys: Any, price: float, book: float, says: str
) -> None:
    runpod.price = price
    with pytest.raises(SystemExit):
        run(world, book=book)
    assert says in capsys.readouterr().err
    assert runpod.booked == []


def test_a_placeholder_price_is_not_a_price(world: World, runpod: FakeRunpod, capsys: Any) -> None:
    edit_entry(world, cloud="community")
    with pytest.raises(SystemExit):
        run(world)
    assert "does not rent" in capsys.readouterr().err


def test_what_the_files_can_refuse_is_refused_before_the_price_is_asked(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(runpod, "card", lambda *a: pytest.fail("asked for a price"))
    bad: list[dict[str, Any]] = [
        {"host": {"tier": "h100"}},
        {"uploads": [{"paths": ["gone"], "dest": "/x"}]},
        {"checkpoint": None},
    ]
    for over in bad:
        with pytest.raises(SystemExit):
            c = world.ctx(world.job(**over), "pod", remote=pod_machine())
            commands.run(c, skip_ladder="a fixture", book=9)
    assert runpod.booked == []


def test_no_key_says_where_it_comes_from(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    monkeypatch.setattr(runpod_api, "api", runpod_api.Api())
    monkeypatch.delenv("RUNPOD_API_KEY", raising=False)
    with pytest.raises(SystemExit):
        run(world)
    assert "RUNPOD_API_KEY" in capsys.readouterr().err
