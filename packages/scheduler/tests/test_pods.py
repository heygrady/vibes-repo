"""Design goal: a pod is rented only by this run's own yes to a price, and is always given back
(docs/runpod.md). RunPod here is an object in memory: no test opens a connection, and none can
book anything."""

from __future__ import annotations

from typing import Any

import pytest
from vibes_scheduler import commands, pod_entry, pod_host, pods
from vibes_scheduler.cli import main
from vibes_scheduler.follow import SESSION_LOST
from vibes_scheduler.runpod_api import ApiError

from .conftest import World
from .pod_fakes import (
    ENTRY,
    FakeRunpod,
    ends_with,
    pod_machine,
    record,
    rent_from_a_fake,
    run,
)


@pytest.fixture
def runpod(world: World, monkeypatch: pytest.MonkeyPatch) -> FakeRunpod:
    return rent_from_a_fake(world, monkeypatch)


# --- one run on one pod --------------------------------------------------------------------------


def test_a_run_books_a_pod_uses_it_and_gives_it_back(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    seen = ends_with(monkeypatch, 0)
    host = pod_machine()
    assert run(world, host) == 0
    assert seen == ["root@10.0.0.9"]  # the job ran at the booked pod's address
    body, once = runpod.booked[0]
    assert once and body["gpu"]["id"] == ENTRY["gpu"] and body["disk"] == 100
    assert body["startSsh"] is True and body["ports"] == ["22/tcp"]
    assert "mounts" not in body and "env" not in body  # nothing that costs after it, no secret
    assert body["stopAt"] == "2027-01-15T14:00:00Z"  # 6 h after the clock's start
    assert any(k.endswith("pod-guard.sh") for k in host.sent)
    assert runpod.held == {} and record(world) == {}
    assert "ended pod pod1" in capsys.readouterr().out


@pytest.mark.parametrize("code", [1, 124, SESSION_LOST])
def test_a_failed_or_timed_out_job_ends_the_pod_too(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, code: int
) -> None:
    ends_with(monkeypatch, code)
    assert (
        run(
            world,
            pod_machine(
                (
                    "/DONE 2>",
                    0,
                    f"{code}\n",
                )
            ),
        )
        == code
    )
    assert runpod.held == {}


def test_a_refusal_after_the_booking_ends_the_pod(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    ends_with(monkeypatch, SystemExit(1))
    with pytest.raises(SystemExit):
        run(world)
    assert runpod.held == {}


@pytest.mark.parametrize("needle", ["echo up", "echo ready", "pod-guard.sh"])
def test_a_pod_that_cannot_be_set_up_is_ended(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, needle: str
) -> None:
    seen = ends_with(monkeypatch, 0)
    with pytest.raises(SystemExit):
        run(
            world,
            pod_machine(
                (
                    needle,
                    255,
                )
            ),
        )
    assert runpod.held == {} and record(world) == {} and seen == []


def test_a_pod_dearer_than_the_limit_is_ended_at_once(
    world: World, runpod: FakeRunpod, capsys: Any
) -> None:
    runpod.cost = 0.9
    with pytest.raises(SystemExit):
        run(world)
    assert runpod.held == {} and "over the limit" in capsys.readouterr().err


def test_a_job_still_running_keeps_its_pod(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    """Ctrl-C and `--no-follow` leave the job alone, as on every host."""
    ends_with(monkeypatch, 130)
    host = pod_machine(
        (
            "/PID; do",
            0,
            "live t1\n@@0\n",
        )
    )
    assert run(world, host) == 130
    assert list(runpod.held) == ["pod1"]
    assert "pod end --host pod" in capsys.readouterr().out
    # the same command finds it again, books nothing and needs no yes
    host.reply("/PID; do", 0, "@@0\n")
    ends_with(monkeypatch, 0)
    assert run(world, host, book=None) == 0
    assert len(runpod.booked) == 1 and runpod.held == {}


def test_results_not_proven_off_the_pod_keep_it(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    """The job did its work and the receipt is missing: ending the pod would lose the only copy."""
    ends_with(monkeypatch, 1)
    host = pod_machine(
        (
            "/DONE 2>",
            0,
            "0\n",
        )
    )
    assert run(world, host) == 1
    assert "NOT proven" in capsys.readouterr().out and list(runpod.held) == ["pod1"]
    monkeypatch.setattr(commands, "pull", lambda c: 0)  # `pull` proves them, and gives it back
    assert commands.fetch(world.ctx(world.job(uploads=[]), "pod", remote=host)) == 0
    assert runpod.held == {}


def test_keep_session_keeps_the_pod_for_the_next_run(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    ends_with(monkeypatch, 0)
    assert run(world, keep_session=True) == 0
    assert list(runpod.held) == ["pod1"]
    long = {"max_hours": 5.4}  # it fitted the whole rental; an hour of that is gone
    pods.time.sleep(3600)
    with pytest.raises(SystemExit):
        run(world, book=None, job=long)
    assert run(world, book=None) == 0
    assert runpod.held == {}


def test_a_pod_that_stopped_meanwhile_is_cleared_and_a_new_one_needs_a_new_yes(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    ends_with(monkeypatch, 0)
    run(world, keep_session=True)
    runpod.held["pod1"]["status"] = "EXITED"
    with pytest.raises(SystemExit):
        run(world, book=None)
    assert runpod.held == {} and len(runpod.booked) == 1


def test_a_pod_that_will_not_end_is_said_loudly_and_fails_the_run(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    ends_with(monkeypatch, 0)
    host = pod_machine()

    def job(c: Any, *_: Any, **__: Any) -> int:
        runpod.trouble = [ApiError(500, "try later")] * pods.END_TRIES
        return 0

    monkeypatch.setattr(commands, "run_here", job)
    assert run(world, host) == 1
    assert "could not be ended" in capsys.readouterr().out
    assert record(world)["id"] == "pod1"  # `pod end` still knows it


def test_the_follower_learns_that_the_pod_is_gone(world: World, runpod: FakeRunpod) -> None:
    pod_entry.save(world.repo().state, "pod", {"id": "pod1"})
    watch = pods.PodWatch(world.ctx(world.job(), "pod"))
    runpod.held["pod1"] = {"status": "RUNNING"}
    assert not watch.lost()
    runpod.held["pod1"]["status"] = "EXITED"
    assert watch.lost()
    runpod.held.clear()
    assert watch.lost()


# --- a booking that goes wrong -------------------------------------------------------------------


def test_a_lost_answer_is_asked_again_as_the_same_booking(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    ends_with(monkeypatch, 0)
    runpod.trouble = [ApiError(0, "no answer")]
    assert run(world) == 0
    (_, first), (_, second) = runpod.booked
    assert first == second


def test_a_refused_booking_leaves_nothing_behind(
    world: World, runpod: FakeRunpod, capsys: Any
) -> None:
    runpod.trouble = [ApiError(402, "balance too low")]
    with pytest.raises(SystemExit):
        run(world)
    assert "balance too low" in capsys.readouterr().err
    assert len(runpod.booked) == 1 and record(world) == {}


def test_a_pod_nobody_recorded_stops_a_second_booking(
    world: World, runpod: FakeRunpod, capsys: Any
) -> None:
    runpod.held["stray"] = {"id": "stray", "name": "vs-fixture-pod", "status": "RUNNING",
                            "cost": 0.5, "createdAt": "2026-12-25T10:00:00Z"}  # fmt: skip
    with pytest.raises(SystemExit):
        run(world)
    assert "stray" in capsys.readouterr().err and runpod.booked == []
    args = ["--repo", str(world.repo_root), "pod"]
    assert main([*args, "status", "--host", "pod"]) == 0
    assert "stray" in capsys.readouterr().out
    runpod.held["other"] = {"id": "other", "name": "someone-elses", "status": "RUNNING"}
    assert main([*args, "end", "--host", "pod"]) == 0
    assert list(runpod.held) == ["other"]  # only this host's name is ours to end


# --- the owner's Drive login ----------------------------------------------------------------------


def test_a_job_that_reads_another_jobs_leftovers_books_nothing(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    ends_with(monkeypatch, 0)
    assert run(world, job={"env": {"RUN_OUT": "/workspace/job/out", "D": "/workspace/job/x"}}) == 0
    assert len(runpod.booked) == 1  # its own folder is no leftover
    with pytest.raises(SystemExit):
        run(world, job={"env": {"STORE": "/workspace/r6-base/blocks.sqlite"}})
    assert "nothing booked: t1 reads /workspace/r6-base" in capsys.readouterr().err
    assert len(runpod.booked) == 1 and record(world) == {}


def test_a_drive_job_without_a_login_prints_the_steps_waits_and_gives_up(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    seen = ends_with(monkeypatch, 0)
    host = pod_machine(
        (
            "rclone listremotes",
            1,
        )
    )
    with pytest.raises(SystemExit):
        run(world, host, job={"drive": {"writes": "x"}})
    out, err = capsys.readouterr()
    assert "Only the owner can give it one" in out and "ssh://root@10.0.0.9:6762" in out
    assert "delete that client" in out and "no Drive login" in err
    assert runpod.held == {} and seen == []
    assert not any("rclone.conf" in k or "token" in k for k in host.sent)  # none was sent


def test_a_login_given_while_it_waits_starts_the_job(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen = ends_with(monkeypatch, 0)
    tries = iter([1, 1, 0])
    host = pod_machine()
    monkeypatch.setattr(pod_host, "has_login", lambda c: next(tries) == 0)
    assert run(world, host, job={"drive": {"writes": "x"}}) == 0
    assert len(seen) == 1


# --- stop, pull and release ----------------------------------------------------------------------


def test_stop_keeps_the_pod_and_release_ends_it(
    world: World, runpod: FakeRunpod, monkeypatch: pytest.MonkeyPatch, capsys: Any
) -> None:
    ends_with(monkeypatch, 0)
    run(world, keep_session=True)
    c = world.ctx(world.job(uploads=[]), "pod", remote=pod_machine())
    assert commands.stop(c) == 0 and list(runpod.held) == ["pod1"]
    assert commands.stop(c, release=True) == 0 and runpod.held == {}


def test_a_host_with_no_pod_is_said_plainly(world: World, runpod: FakeRunpod, capsys: Any) -> None:
    args = ["--repo", str(world.repo_root)]
    assert main([*args, "pull", str(world.job()), "--host", "pod"]) == 1
    assert "no pod is booked" in capsys.readouterr().out
    assert main([*args, "status", "--host", "pod"]) == 0
    assert "no pod is booked" in capsys.readouterr().out


def test_a_whole_submit_goes_to_the_booked_pod(world: World, runpod: FakeRunpod) -> None:
    """Nothing stubbed but the machine: the job is staged and started as on any ssh host."""
    host = pod_machine(("mkdir -p",), ("perl -pi",), ("; true",), ("|| echo missing",))
    host.reply("echo up;", 0, "up\nRTX 3090, 0 MiB, 24576 MiB\n90G\n")
    host.reply("setsid bash driver.sh", 0, "77\n").reply("; echo @@0", 0, "@@0\n")

    def live() -> str:
        started = any("setsid bash driver.sh" in x for x in host.calls)
        return "live t1\n@@0\n" if started else "@@0\n"

    host.reply("/PID; do", 0, live)
    c = world.ctx(world.job(uploads=[], host={"tier": "3090"}), "pod", remote=host)
    assert commands.run(c, no_follow=True, skip_ladder="a fixture", book=0.5) == 0
    sent = {k.rsplit("/", 1)[-1]: v.decode() for k, v in host.sent.items()}
    assert "driver.sh" in sent and "export JOB_GPU_GIB=24\n" in sent["job.env"]
    assert list(runpod.held) == ["pod1"]  # it runs: the pod stays
