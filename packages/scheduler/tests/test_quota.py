"""Design goal: a repo over a budget on a host is cleared as far as policy allows, then refused
new full runs with the five biggest folders named; smokes still go; nothing whose record says its
only copy is there is evicted; another repo's folder is not counted as this repo's. A budget
first seen exceeded warns for three days before it refuses."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from vibes_scheduler import quota
from vibes_scheduler.storage_host import prune_plan

from .conftest import FakeRemote

KIB = 1024 * 1024  # KiB in a GiB


def du(records: dict[str, dict[str, str]], sizes: dict[str, int], total: int) -> str:
    lines = [f"{g * KIB}\t./{p}" for p, g in sizes.items()] + [f"{total * KIB}\t."]
    body = [f"./{p}/asset.json\t{json.dumps(r)}" for p, r in records.items()]
    return "\n".join([*lines, quota.RECORDS, *body]) + "\n"


SIZES = {"other": 50, "other/x": 50, "shared": 60, "shared/only": 40, "shared/hf": 20,
         "runs": 9, "runs/r1": 9, "loose": 1}  # fmt: skip
RECORDS = {
    "other": {"designation": "keep", "record": "external:other"},
    "shared/only": {"designation": "keep", "record": "this"},
}
OUT = du(RECORDS, SIZES, 120)


def test_usage_leaves_other_repos_out_and_marks_the_only_copy() -> None:
    found = quota.parse_usage(OUT)
    assert found.total == 120 * 2**30 and found.mine == 70 * 2**30
    top = found.biggest(3, own=True)
    assert [(p, s) for p, _, s in top] == [
        ("shared/only", True),
        ("shared/hf", False),
        ("runs/r1", False),
    ]


def budget(world, **entry: object) -> None:  # type: ignore[no-untyped-def]
    path = world.repo_root / "hosts.json"
    hosts = json.loads(path.read_text())
    hosts["hosts"]["box"] |= entry
    path.write_text(json.dumps(hosts))


def host() -> FakeRemote:
    return (
        FakeRemote()
        .reply("du -k -d 2", 0, OUT)
        .reply("for d in */", 0, "")  # no runs
        .reply(" rows ", 0, "[]")
        .reply("squeue -h -o %i", 0, "")
        .reply("-name HOLD", 0, "")
        .reply("for d in */", 0, "")
        .reply("-xtype l", 0, "")
    )


def gate(world, remote: FakeRemote, mode: str) -> None:  # type: ignore[no-untyped-def]
    repo = world.repo()
    quota.gate(repo, repo.host(), mode, remote)


def test_no_budget_asks_the_host_nothing(world) -> None:  # type: ignore[no-untyped-def]
    remote = FakeRemote()
    gate(world, remote, "full")
    assert remote.calls == []


def seen_over(world, days: float) -> None:  # type: ignore[no-untyped-def]
    state = world.repo_root / ".local" / "state"
    state.mkdir(parents=True, exist_ok=True)
    (state / quota.SINCE).write_text(json.dumps({"box": time.time() - days * 86400}))


def test_a_budget_warns_for_three_days_before_it_refuses(world, capsys) -> None:  # type: ignore[no-untyped-def]
    budget(world, budget_gib=60)
    gate(world, host(), "full")  # the first time it is seen over: it warns and goes
    said = "".join(capsys.readouterr())
    assert "this full run goes, and from" in said
    seen_over(world, 2.9)
    gate(world, host(), "full")
    seen_over(world, 3.1)
    with pytest.raises(SystemExit):
        gate(world, host(), "full")
    budget(world, budget_gib=80)  # back under: forgotten, so the next excess gets its days
    gate(world, host(), "full")
    assert json.loads((world.repo_root / ".local" / "state" / quota.SINCE).read_text()) == {}


def test_over_budget_refuses_a_full_run_and_names_the_folders(world, capsys) -> None:  # type: ignore[no-untyped-def]
    budget(world, budget_gib=60)
    seen_over(world, 4)
    remote = host()
    gate(world, remote, "smoke")
    assert remote.calls == []  # a smoke still runs
    with pytest.raises(SystemExit):
        gate(world, remote, "full")
    said = "".join(capsys.readouterr())
    assert "holds 70.0 GiB, over this repo's budget_gib of 60.0 GiB" in said
    assert "shared/only  (only copy is here: file it on Drive first, never delete it)" in said
    assert "other/x" not in said and "Smokes and burn-ins still run" in said
    assert not any("rm -rf" in c for c in remote.calls)


def test_the_host_budget_counts_every_repo(world, capsys) -> None:  # type: ignore[no-untyped-def]
    budget(world, host_budget_gib=100)
    seen_over(world, 4)
    with pytest.raises(SystemExit):
        gate(world, host(), "full")
    said = "".join(capsys.readouterr())
    assert "holds 120.0 GiB, over host_budget_gib" in said and "other/x" in said


def test_under_budget_runs(world) -> None:  # type: ignore[no-untyped-def]
    budget(world, budget_gib=80, host_budget_gib=200)
    gate(world, host(), "full")


def test_the_oldest_cache_parts_go_until_it_fits(world) -> None:  # type: ignore[no-untyped-def]
    budget(world, budget_gib=60)
    rows = [
        {"path": "shared/hf", "kind": "asset", "bytes": 20 * 2**30,
         "record": {"designation": "cache", "rebuild": "hub"}},
        {"path": "shared/mine", "kind": "asset", "bytes": 1,
         "record": {"designation": "cache", "rebuild": "x", "record": "this"}},
    ]  # fmt: skip
    root = world.host_root
    units = [
        {"path": f"{root}/shared/hf/{n}", "bytes": 8 * 2**30, "newest": t}
        for n, t in (("new", 3.0), ("old", 1.0), ("mid", 2.0))
    ]
    remote = host().reply(" rows ", 0, json.dumps(rows)).reply(" plan-prune ", 0, json.dumps(units))
    repo = world.repo()
    sess = quota.Session(repo.state, "t", remote)
    got = quota.cache_targets(repo, repo.host(), sess, 10 * 2**30, remote)
    assert [t.path.rsplit("/", 1)[1] for t in got] == ["old", "mid"]
    assert sum("plan-prune" in c for c in remote.calls) == 1  # the only copy is not planned
    remote.reply("squeue -h -o %i", 0, "41\n")
    assert quota.cache_targets(repo, repo.host(), sess, 10 * 2**30, remote) == []


def test_a_prune_plan_never_takes_an_only_copy(tmp_path: Path) -> None:
    for name, record in (("a", None), ("b", {"designation": "keep", "record": "this"})):
        unit = tmp_path / name
        unit.mkdir()
        (unit / "data").write_bytes(b"x" * 8192)
        if record:
            (unit / "asset.json").write_text(json.dumps(record))
    assert [Path(u["path"]).name for u in prune_plan(tmp_path, 0)] == ["a"]
