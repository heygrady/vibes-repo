"""RunPod as an object in memory, for the pod tests: nothing here opens a connection or can book
anything."""

from __future__ import annotations

import json
import time
from types import SimpleNamespace
from typing import Any

import pytest
from vibes_scheduler import commands, pod_entry, pod_host, pods, runpod_api
from vibes_scheduler.runpod_api import ApiError

from .conftest import KeepingRemote, World

ENTRY: dict[str, Any] = {
    "kind": "runpod",
    "gpu": "NVIDIA GeForce RTX 3090",
    "image": "runpod/pytorch:x",
    "disk_gib": 100,
    "max_usd_per_hour": 0.6,
    "max_rental_hours": 6,
    "rclone_remote": "gdrive",
}
SSH = {"host": "10.0.0.9", "port": 6762, "username": "root", "command": "ssh"}


class FakeRunpod:
    """RunPod's side: a price, and the pods it holds."""

    def __init__(self) -> None:
        self.price, self.cost = 0.5, 0.5
        self.held: dict[str, dict[str, Any]] = {}
        self.booked: list[tuple[dict[str, Any], str]] = []
        self.trouble: list[ApiError] = []  # what the next calls to `create` or `delete` raise

    def card(self, gpu: str, cloud: str) -> dict[str, Any]:
        price = {"secure": self.price, "community": 0.5}
        return {"id": gpu, "secure": True, "community": False, "price": price,
                "availability": "HIGH"}  # fmt: skip

    def create(self, body: dict[str, Any], once: str) -> dict[str, Any]:
        self.booked.append((body, once))
        if self.trouble:
            raise self.trouble.pop(0)
        pod = {"id": f"pod{len(self.held) + 1}", "name": body["name"], "status": "RUNNING",
               "cost": self.cost, "ssh": {"direct": SSH}, "stopAt": body["stopAt"],
               "createdAt": "2026-12-25T10:00:00Z"}  # fmt: skip
        self.held[pod["id"]] = pod
        return pod

    def pod(self, pod_id: str) -> dict[str, Any] | None:
        return self.held.get(pod_id)

    def pods(self) -> list[dict[str, Any]]:
        return list(self.held.values())

    def delete(self, pod_id: str) -> None:
        if self.trouble:
            raise self.trouble.pop(0)
        self.held.pop(pod_id, None)


class Clock(SimpleNamespace):
    """Time that moves only when somebody sleeps."""

    def __init__(self) -> None:
        super().__init__(strftime=time.strftime, localtime=time.localtime)
        self.now = 1_800_000_000.0

    def time(self) -> float:
        return self.now

    def sleep(self, seconds: float) -> None:
        self.now += seconds


def rent_from_a_fake(world: World, monkeypatch: pytest.MonkeyPatch) -> FakeRunpod:
    """A `pod` host in the repo, and RunPod and the clock replaced."""
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["pod"] = dict(ENTRY)
    path.write_text(json.dumps(data))
    fake, clock = FakeRunpod(), Clock()
    monkeypatch.setattr(runpod_api, "api", fake)
    monkeypatch.setattr(pods, "time", clock)
    monkeypatch.setattr(pod_host, "time", clock)
    return fake


def pod_machine(*answers: tuple[Any, ...]) -> KeepingRemote:
    """The pod over ssh: idle, with its tools, no run of the job and a Drive login; ANSWERS are
    replies that differ."""
    host = KeepingRemote()
    host.reply("echo up", 0, "up\n").reply("echo ready", 0, "ready\n").reply("pod-guard.sh", 0)
    host.reply("/DONE 2>", 1).reply("kill -0", 0, "@@0\n").reply("rclone listremotes", 0)
    for answer in answers:
        host.reply(*answer)
    return host


def edit_entry(world: World, **over: Any) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["pod"] |= over
    path.write_text(json.dumps(data))


def ends_with(monkeypatch: pytest.MonkeyPatch, code: int | BaseException) -> list[str]:
    """The job itself is not the subject here: `run_here` ends with CODE."""
    seen: list[str] = []

    def job(c: Any, *_: Any, **__: Any) -> int:
        seen.append(c.conf.ssh)
        if isinstance(code, BaseException):
            raise code
        return code

    monkeypatch.setattr(commands, "run_here", job)
    return seen


def run(
    world: World, host: KeepingRemote | None = None, book: float | None = 0.5, **kw: Any
) -> int:
    over = kw.pop("job", {})
    c = world.ctx(world.job(uploads=[], **over), "pod", remote=host or pod_machine())
    return commands.run(c, skip_ladder="a fixture", book=book, **kw)


def record(world: World) -> dict[str, Any]:
    return pod_entry.load(world.repo().state, "pod")
