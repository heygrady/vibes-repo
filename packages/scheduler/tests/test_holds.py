"""Design goal: a held run stays out of every deletion (`clean`, the passes and `host rm`) until
its date or a release; `host rm --force` alone goes past it; a hold lasts at most 14 days; holds
that cannot be read delete nothing."""

from __future__ import annotations

import datetime as dt

import pytest
from vibes_scheduler import holds
from vibes_scheduler.safe_delete import Target, safe_delete
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote


def day(ahead: int) -> str:
    return (dt.date.today() + dt.timedelta(days=ahead)).isoformat()


def a_host(root: str, until: str, rc: int = 0) -> FakeRemote:
    return (
        FakeRemote()
        .reply("-type l -exec", 0, "")
        .reply("-name HOLD", rc, f"{root}/runs/kept/HOLD\t{until}\tuntil the fit settles\n")
        .reply("du -sk", 0, f"4\t{root}/runs/kept\n4\t{root}/runs/free\n")
        .reply("! -type d", 0, "freed 1024\n")
        .reply("-xtype l", 0, "")
        .reply("rm -rf", 0, "")
    )


def delete(world, host: FakeRemote, *names: str, force: bool = False) -> tuple[int, int]:  # type: ignore[no-untyped-def]
    sess = Session(world.repo_root / ".local" / "state", "t", host)
    targets = [Target(f"{world.host_root}/runs/{n}", "old") for n in names]
    return safe_delete(sess, world.repo().host(), targets, force=force)


def test_a_held_run_stays_unless_forced(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = a_host(str(world.host_root), day(3))
    assert delete(world, host, "kept", "free") == (1, 1)
    assert "until the fit settles" in capsys.readouterr().out
    assert not any(f"rm -rf -- {world.host_root}/runs/kept" in c for c in host.calls)
    assert delete(world, host, "kept", force=True) == (1, 0)


def test_a_hold_past_its_date_holds_nothing(world) -> None:  # type: ignore[no-untyped-def]
    assert delete(world, a_host(str(world.host_root), day(-1)), "kept") == (1, 0)


def test_holds_that_cannot_be_read_delete_nothing(world) -> None:  # type: ignore[no-untyped-def]
    host = a_host(str(world.host_root), day(3), rc=255)
    assert delete(world, host, "free") == (0, 1)
    assert not any("rm -rf" in c for c in host.calls)


def test_a_hold_covers_the_run_its_parts_and_its_parents() -> None:
    hold = holds.Hold("/r/runs/a", "2099-01-01", "why")
    assert hold.covers("/r/runs/a") and hold.covers("/r/runs/a/out") and hold.covers("/r/runs")
    assert not hold.covers("/r/runs/ab")


@pytest.mark.parametrize("until", [day(15), day(-1), "soon"])
def test_a_hold_is_at_most_fourteen_days(world, until: str) -> None:  # type: ignore[no-untyped-def]
    sess = Session(world.repo_root / ".local" / "state", "t", FakeRemote())
    with pytest.raises(SystemExit):
        holds.set_holds(sess, world.repo().host(), ["a"], until, "why")


def test_hold_and_release_write_beside_the_run(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("test -d", 0, "").reply("mktemp", 0, "")
    sess = Session(world.repo_root / ".local" / "state", "t", host)
    conf = world.repo().host()
    assert holds.set_holds(sess, conf, ["a"], day(14), "the fit") == 0
    assert f"{world.host_root}/runs/a/HOLD" in host.calls[-1] and "'the fit'" in host.calls[-1]
    assert holds.release(sess, conf, ["a"]) == 0
    assert "rm -f" in host.calls[-1]
    assert holds.set_holds(sess, conf, ["../x"], day(1), "why") == 1


def test_a_pattern_hold_covers_runs_not_made_yet(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root = str(world.host_root)
    line = f"{root}/HOLDS\tchain-v28*\t{day(3)}\tthe chain\n"
    host = a_host(root, day(3))
    host.reply("-name HOLD", 0, line)
    assert delete(world, host, "chain-v28-full", "free") == (1, 1)
    out = capsys.readouterr().out
    assert f"{root}/runs/chain-v28* held until" in out


def test_what_a_pattern_covers() -> None:
    hold = holds.Hold("/r", "2099-01-01", "why", "chain-v28*")
    assert hold.covers("/r/runs/chain-v28-smoke") and hold.covers("/r/runs/chain-v28/out")
    assert hold.covers("/r/runs") and hold.covers("/r") and hold.covers("/r/sub/runs/chain-v28")
    assert not hold.covers("/r/runs/chain-v27") and not hold.covers("/r/assets/chain-v28")
    assert not hold.covers("/other/runs/chain-v28")


def test_a_pattern_is_held_and_released_in_one_file(world) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("awk", 0, "")
    sess = Session(world.repo_root / ".local" / "state", "t", host)
    conf = world.repo().host()
    assert holds.set_holds(sess, conf, ["chain-v28*"], day(14), "the chain") == 0
    assert f"{world.host_root}/HOLDS" in host.calls[-1] and "test -d" not in "".join(host.calls)
    assert holds.release(sess, conf, ["chain-v28*"]) == 0
    assert holds.set_holds(sess, conf, ["*"], day(1), "why") == 1


def test_the_shell_guard_for_other_deletions_reads_the_hold_above_it() -> None:
    guard = holds.stop_if_held()
    assert '[ -f "$d/HOLD" ]' in guard and "exit 0" in guard and "d=${d%/*}" in guard
