"""This Mac as a host: named only, inside its own folder, within what is free, ended whole."""

from __future__ import annotations

import json
import os
import signal
import subprocess
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import Host, commands, detached, local_host, safe_delete
from vibes_scheduler.local_host import Free, Proc
from vibes_scheduler.ssh import LocalRemote

from .conftest import FakeRemote, World


def add_mac(world: World, **entry: Any) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["mac"] = {"kind": "local", **entry}
    path.write_text(json.dumps(data))


def refusal(call: Any, capsys: pytest.CaptureFixture[str]) -> str:
    with pytest.raises(SystemExit):
        call()
    return capsys.readouterr().err


# --- named, never a default ---------------------------------------------------------------------


def test_it_is_used_only_when_named(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    add_mac(world)
    assert world.repo().host("mac").is_local
    data = json.loads((world.repo_root / "hosts.json").read_text())
    (world.repo_root / "hosts.json").write_text(json.dumps({**data, "default": "mac"}))
    assert "--host mac" in refusal(lambda: world.repo().host(), capsys)


def test_home_paths_in_the_entry_are_spelled_out(world: World) -> None:
    add_mac(world, host_core="~/bin/host-core", uv_cache_dir="~/uv", hf_home="~/hf")
    host = world.repo().host("mac")
    assert host.host_core == str(Path.home() / "bin/host-core")
    assert host.host_env["UV_CACHE_DIR"] == str(Path.home() / "uv")
    assert host.host_env["HF_HOME"] == str(Path.home() / "hf")


def test_jobs_here_share_the_machines_uv_cache_unless_the_entry_names_one(world: World) -> None:
    add_mac(world)
    assert world.repo().host("mac").host_env["UV_CACHE_DIR"] == str(Path.home() / ".cache/uv")


def test_commands_run_in_a_bash_here_with_a_small_environment(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("VIRTUAL_ENV", "/somewhere")
    monkeypatch.setenv("SECRET_TOKEN", "x")
    monkeypatch.setenv("SSH_AUTH_SOCK", "/agent")
    argv = LocalRemote(path=("/opt/bin",)).argv("echo hi")
    assert argv[:2] == ["/usr/bin/env", "-i"] and argv[-3:] == ["/bin/bash", "-c", "echo hi"]
    assert not any(a.startswith(("VIRTUAL_ENV", "SECRET", "SSH_AUTH")) for a in argv)
    assert any(a.startswith("PATH=/opt/bin:/usr/bin") for a in argv)
    assert "SSH_AUTH_SOCK=/agent" in LocalRemote().argv("x", forward_agent=True)


# --- inside its own folder ----------------------------------------------------------------------


def test_a_root_the_scheduler_did_not_make_is_refused(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    (repo / "sub").mkdir(parents=True)
    root = repo / ".local" / "jobs"
    assert local_host.root_problem(root, repo) is None
    local_host.claim_root(root)
    assert local_host.root_problem(root, repo) is None  # its own, found again
    for bad in (repo, tmp_path, Path("/"), Path.home(), repo / "a b", repo / ".." / "x"):
        assert local_host.root_problem(bad, repo), bad
    (repo / "sub" / "work.txt").write_text("somebody's")
    assert "did not make" in str(local_host.root_problem(repo / "sub", repo))
    (root / "runs").symlink_to(repo / "sub")
    assert "link" in str(local_host.root_problem(root, repo))


@pytest.mark.parametrize(
    "over",
    [
        {"name": "../../evil"},
        {"outputs_dir": "/elsewhere/out"},
        {"outputs_dir": "/workspace/job/../../../../out"},
        {"uploads": [{"paths": ["code"], "dest": "/elsewhere"}]},
    ],
)
def test_a_job_that_would_write_outside_the_root_is_refused_by_every_command(
    world: World, capsys: pytest.CaptureFixture[str], over: dict[str, Any]
) -> None:
    add_mac(world)
    job = world.job()
    job.write_text(json.dumps({**json.loads(job.read_text()), **over}))
    said = refusal(lambda: world.ctx(job, "mac"), capsys)
    assert "outside" in said or "plain folder name" in said


def test_host_rm_does_not_follow_a_link_out_of_the_root(tmp_path: Path) -> None:
    root, away = tmp_path / "root", tmp_path / "away"
    root.mkdir()
    away.mkdir()
    (root / "link").symlink_to(away)
    conf = Host("mac", "", str(root), (), {"kind": "local"})
    assert "link" in str(safe_delete.refusal(conf, f"{root}/link/keep.txt"))
    assert safe_delete.refusal(conf, f"{root}/link") is None  # the link itself, not its target
    assert "outside" in str(safe_delete.refusal(conf, str(away)))


# --- within what is free ------------------------------------------------------------------------


def test_free_memory_swap_and_disk_are_read_from_sysctl() -> None:
    text = "25769803776\n50\ntotal = 5120.00M  used = 2048.00M  free = 3072.00M  (encrypted)\n"
    assert local_host.parse_free(text, 40 * 2**30) == Free(12.0, 2.0, 40.0)
    assert local_host.parse_free("sysctl: unknown oid\n", 1) is None


@pytest.mark.parametrize(
    ("free", "plan", "host", "why"),
    [
        (Free(12, 0, 100), {"memory_gib": 8}, {}, None),
        (Free(12, 0, 100), {"memory_gib": 9}, {}, "stays free"),
        (Free(12, 0, 100), {"memory_gib": 5}, {"gpu": "any", "gpu_gib": 4}, "stays free"),
        (Free(20, 8.5, 100), {"memory_gib": 1}, {}, "swap"),
        (Free(20, 0, 20), {"memory_gib": 1, "disk_gib": 6}, {}, "disk"),
        (Free(20, 0, 100), {}, {}, "no plan.memory_gib"),
        (None, {"memory_gib": 1}, {}, "cannot read"),
    ],
)
def test_a_job_must_fit_what_is_free_now(
    free: Free | None, plan: dict[str, Any], host: dict[str, Any], why: str | None
) -> None:
    said = local_host.launch_problems({"plan": plan, "host": host}, free, {"min_free_gib": 1})
    assert (not said) if why is None else (len(said) == 1 and why in said[0])


def test_what_an_earlier_run_left_here_is_not_planned_again(tmp_path: Path) -> None:
    def put(name: str, kib: int) -> None:
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_bytes(b"x" * kib * 1024)

    for name, kib in (("envs/score-abc/READY", 4), ("envs/score-abc/venv/torch", 400),
                      ("envs/scorer-abc/READY", 4), ("envs/score-def/venv/torch", 400),
                      ("cache/models__s11/k1/used", 4), ("cache/models__s11/k1/data/w", 200),
                      ("cache/models__s12/k1/used", 4)):  # fmt: skip
        put(name, kib)
    job = {
        "environment": {"recipe": "score"},
        "drive": {"reads": {"model": "models/s11", "cards": {"from": "cards", "only": ["a"]}}},
        "plan": {"memory_gib": 1, "disk_gib": 5},
    }
    here = local_host.already_here(job, tmp_path, tmp_path / "cache")
    assert here * 2**20 == pytest.approx(4 + 400 + 4 + 200, abs=20)
    assert local_host.already_here({}, tmp_path, tmp_path / "cache") == 0
    said = local_host.launch_problems(job, Free(20, 0, 18), {}, 1.5)
    assert len(said) == 1 and "plans 5 (1.5 of it is here already)" in said[0]
    assert not local_host.launch_problems(job, Free(20, 0, 18), {}, 2.0)


# --- started and ended whole --------------------------------------------------------------------


def test_the_driver_is_told_from_a_process_that_took_its_pid(world: World) -> None:
    add_mac(world)
    host = FakeRemote().reply("PID", out="4242\n")
    c = world.ctx(world.job(), "mac", remote=host)
    c.control.launch(c, {}, 1, 0)
    assert "setsid bash" not in host.calls[-1] and "POSIX::setsid" in host.calls[-1]
    assert f"> {detached.START}" in host.calls[-1]
    c.control.state(c)
    assert "lstart" in host.calls[-1] and detached.START in host.calls[-1]


class Table:
    """A process table: pid -> (ppid, session); `kill` removes, except who ignores TERM."""

    def __init__(self, rows: dict[int, tuple[int, int]], stubborn: set[int]) -> None:
        self.rows, self.stubborn, self.sent = rows, stubborn, []

    def procs(self) -> list[Proc]:
        return [Proc(p, parent, f"t{p}") for p, (parent, _) in self.rows.items()]

    def sid(self, pid: int) -> int | None:
        return self.rows[pid][1] if pid in self.rows else None

    def kill(self, pid: int, what: int) -> None:
        self.sent.append((pid, what))
        if pid not in self.rows:
            raise ProcessLookupError
        if what == signal.SIGKILL or pid not in self.stubborn:
            del self.rows[pid]
            self.rows = {p: (1 if up == pid else up, s) for p, (up, s) in self.rows.items()}


def test_stop_ends_every_process_of_the_job_and_nothing_else() -> None:
    table = Table(
        {
            100: (1, 100),  # the driver
            101: (100, 100),
            102: (1, 100),  # its parent died: only the session names it
            103: (101, 103),  # made a session of its own
            104: (103, 103),
            200: (1, 200),  # somebody's editor
            201: (200, 200),
        },
        stubborn={104},
    )
    ended = local_host.end_tree(
        100, 2, procs=table.procs, sid=table.sid, kill=table.kill, sleep=lambda _s: None
    )
    assert ended == (5, 0)
    assert set(table.rows) == {200, 201}
    assert (104, signal.SIGKILL) in table.sent  # TERM was not enough
    assert not {200, 201} & {pid for pid, _ in table.sent}


def test_stop_of_a_job_that_is_gone_signals_nobody(
    world: World, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    add_mac(world)
    monkeypatch.setattr(local_host, "end_tree", lambda *_a: pytest.fail("signalled"))
    # the pid file names a live process (this one) that is not the driver
    host = FakeRemote().reply("PID", out="@@0\n").reply("cat ", out=f"{os.getpid()}\n")
    host.reply("lstart", out="@@0\n")
    assert commands.stop(world.ctx(world.job(), "mac", remote=host)) == 0
    assert "not running" in capsys.readouterr().out


# --- uploads ------------------------------------------------------------------------------------


def test_a_big_upload_is_cloned_and_a_small_one_copied(
    world: World, runner: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from vibes_scheduler import transfer
    from vibes_scheduler.ssh import Session

    monkeypatch.setattr(transfer, "CLONE_MB", 1)
    (world.repo_root / "code" / "big.bin").write_bytes(b"x" * (1 << 20))

    def answer(argv: list[str], **_kw: Any) -> Any:
        marker = argv[-1].startswith("test -f")
        return subprocess.CompletedProcess(argv, int(marker)).returncode

    ran = runner(answer)
    dest = world.host_root / "in"
    sess = Session(world.repo_root / ".local", "s", LocalRemote())
    transfer.upload(sess, world.repo_root, "/r", {"paths": ["code"], "dest": str(dest)})
    clones = [a for a in ran.calls if a[:2] == ["/bin/cp", "-c"]]
    assert [a[-1] for a in clones] == [str(dest / "code/big.bin")]
    assert sum(a[0] == "tar" for a in ran.calls) == 1
