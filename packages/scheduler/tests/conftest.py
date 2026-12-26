"""A repo on disk (scheduler.json, hosts.json, assets.json, one job) and a host that answers from
a script. Nothing here starts a process: no shell, no ssh, no Slurm."""

from __future__ import annotations

import json
import subprocess
import tarfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from vibes_scheduler import Ctx, Remote, Repo, drive_pack, processes


class FakeRemote(Remote):
    """A host that answers from a script: `reply(needle, rc, out)` answers every command holding
    `needle` (the latest matching reply wins); a command nothing answers fails the test. Every
    command is recorded in `calls`, so a test asserts on what was sent and on how the answer
    was parsed. No process is started."""

    def __init__(self) -> None:
        super().__init__("fake")
        self.replies: list[tuple[str, int, str | Callable[[], str]]] = []
        self.calls: list[str] = []

    def reply(self, needle: str, rc: int = 0, out: str | Callable[[], str] = "") -> FakeRemote:
        """`out` may be a function, read at each call, for a host whose state moves."""
        self.replies.append((needle, rc, out))
        return self

    def run(
        self, command: str, timeout: float = 60, *, forward_agent: bool = False
    ) -> tuple[int, str]:
        self.calls.append(command)
        for needle, rc, out in reversed(self.replies):
            if needle in command:
                return rc, out if isinstance(out, str) else out()
        raise AssertionError(f"the fake host has no reply for: {command}")

    def send(self, command: str, data: bytes) -> None:
        self.calls.append(command)

    def argv(self, command: str | None = None, *, forward_agent: bool = False) -> list[str]:
        return ["ssh", "fake", command or ""]  # what the fake runner sees for a stream


class KeepingRemote(FakeRemote):
    """A fake host that keeps what is sent to it: {command: bytes}."""

    def __init__(self) -> None:
        super().__init__()
        self.sent: dict[str, bytes] = {}

    def send(self, command: str, data: bytes) -> None:
        super().send(command, data)
        self.sent[command] = data


class FakeRunner:
    """`processes.runner` for tests: `answer(argv, **kw)` decides what each process does (write
    to the `stdout` it is handed, return bytes, an exit code); every argv is recorded."""

    def __init__(self, answer: Callable[..., Any]) -> None:
        self.answer = answer
        self.calls: list[list[str]] = []
        self.sent = bytearray()  # what was written to a popen'd process's stdin

    def run(self, argv: list[str], **kw: Any) -> subprocess.CompletedProcess[Any]:
        self.calls.append(argv)
        got = self.answer(argv, **kw)
        code, out = got if isinstance(got, tuple) else (got, b"")
        return subprocess.CompletedProcess(argv, code, out, b"")

    def popen(self, argv: list[str], **kw: Any) -> Any:
        self.calls.append(argv)
        code = self.answer(argv, **kw)
        stdin = SimpleNamespace(write=self.sent.extend, close=lambda: None)
        return SimpleNamespace(stdout=None, stdin=stdin, returncode=code, wait=lambda: code)


def drive_answer(
    tree: Path, spec: str, about: dict[str, int] | None = None, twice: tuple[str, ...] = ()
) -> Callable[..., Any]:
    """An rclone that serves `tree` as the Drive folder `spec`: `lsjson`, the `copy` of the
    records and `about`. `twice` names paths Drive holds two of. Any other spec is not found."""

    def answer(argv: list[str], **_kw: object) -> tuple[int, str]:
        if argv[:2] == ["rclone", "about"]:
            return 0, json.dumps(about or {})
        if argv[1] == "lsjson":
            if argv[-1] != spec:
                return 3, ""
            entries = [
                {"Path": str(p.relative_to(tree)), "IsDir": p.is_dir(),
                 "Size": -1 if p.is_dir() else p.stat().st_size,
                 "ModTime": f"2026-12-01T00:00:{int(p.stat().st_mtime) % 60:02d}Z"}
                for p in sorted(tree.rglob("*"))
            ]  # fmt: skip
            return 0, json.dumps(entries + [e for e in entries if e["Path"] in twice])
        assert argv[1:3] == ["copy", spec], argv
        for record in tree.rglob("asset.json"):
            target = Path(argv[3]) / record.relative_to(tree)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(record.read_bytes())
        return 0, ""

    return answer


@pytest.fixture
def runner(monkeypatch: pytest.MonkeyPatch) -> Callable[[Callable[..., Any]], FakeRunner]:
    """Install a FakeRunner as `processes.runner` for this test; return it."""

    def install(answer: Callable[..., Any]) -> FakeRunner:
        fake = FakeRunner(answer)
        monkeypatch.setattr(processes, "runner", fake)
        return fake

    return install


@dataclass
class World:
    repo_root: Path
    host_root: Path
    bin: Path

    def repo(self) -> Repo:
        return Repo.load(self.repo_root)

    def job(self, name: str = "t1", **over: object) -> Path:
        body = {
            "name": name,
            "max_hours": 0.2,
            "checkpoint": "short: fixture job",
            "uploads": [{"paths": ["code"], "dest": "/workspace/job/code"}],
            "setup_script": "jobs/setup.sh",
            "run_script": "jobs/run.sh",
            "outputs_dir": "/workspace/job/out",
            "download_to": ".local/work/gpu-host/" + name,
            "host": {"gpus": 0, "cpus": 1, "mem_gb": 1},
            **over,
        }
        path = self.repo_root / "jobs" / f"{name}.json"
        path.write_text(json.dumps(body))
        return path

    def ctx(
        self, job: Path, host: str | None = None, remote: Remote | None = None, mode: str = "full"
    ) -> Ctx:
        return Ctx(self.repo(), job, host, remote=remote or FakeRemote(), mode=mode)


@pytest.fixture
def world(tmp_path: Path) -> World:
    repo_root, host_root, bin_dir = tmp_path / "repo", tmp_path / "host", tmp_path / "bin"
    for d in (repo_root / "jobs", repo_root / "code", host_root, bin_dir):
        d.mkdir(parents=True)
    (repo_root / "code" / "main.py").write_text("print('hi')\n")
    (repo_root / "jobs" / "setup.sh").write_text("echo setup > $HOME_MARK 2>/dev/null; true\n")
    (repo_root / "jobs" / "run.sh").write_text(
        "mkdir -p /workspace/job/out/part-1 && echo result > /workspace/job/out/part-1/r.txt "
        "&& echo 0 > /workspace/job/out/part-1/DONE\n"
    )
    hosts = {
        "default": "box",
        "hosts": {"box": {"ssh": "user@box", "root": str(host_root), "path": [str(bin_dir)]}},
    }
    (repo_root / "hosts.json").write_text(json.dumps(hosts))
    (repo_root / "scheduler.json").write_text(
        json.dumps(
            {
                "hosts": "hosts.json",
                "assets": "assets.json",
                "state": ".local/state",
                "name": "fixture",
                "pullRecord": {"workRoot": ".local/work/gpu-host"},
            }
        )
    )
    (repo_root / "assets.json").write_text(
        json.dumps(
            {
                "home": str(host_root / "assets"),
                "manifests": "manifests",
                "exclude": [],
                "assets": {},
            }
        )
    )
    return World(repo_root, host_root, bin_dir)


@pytest.fixture
def plain_tar(monkeypatch: pytest.MonkeyPatch) -> None:
    """A fast test starts no process: the archive is a plain tar made here."""

    def tar(*args: str) -> None:
        if "-cf" in args:
            archive, folder = args[args.index("-cf") + 1], Path(args[args.index("-C") + 1])
            with tarfile.open(archive, "w") as tf:
                for name in Path(args[args.index("-T") + 1]).read_text().splitlines():
                    tf.add(folder / name, arcname=name)
        else:
            with tarfile.open(args[args.index("-xf") + 1]) as tf:
                tf.extractall(args[args.index("-C") + 1], filter="data")

    monkeypatch.setattr(drive_pack, "_tar", tar)
    monkeypatch.setattr(drive_pack, "_python_zstd", lambda: False)
