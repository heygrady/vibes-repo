"""Design goal: the Drive check finds the repo's folder from this Mac without trusting where the
remote starts, fails with the fix when it cannot, and from one listing tells the account's space,
names held twice, versions past current and previous, expired job outputs, a nested copy of the
Drive path and the total against the repo's budget. It never writes to Drive."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from vibes_scheduler import drive_check, processes, storage

from .conftest import drive_answer

SPEC = "gdrive,root_folder_id=root:projects/fixture"


def local_host(world, **entry: str) -> None:  # type: ignore[no-untyped-def]
    path = world.repo_root / "hosts.json"
    hosts = json.loads(path.read_text())
    hosts["hosts"]["mac"] = {"kind": "local", **entry}
    path.write_text(json.dumps(hosts))


def test_the_mac_starts_at_my_drive_unless_a_drive_root_is_declared(world) -> None:  # type: ignore[no-untyped-def]
    assert drive_check.mac_spec(world.repo()) == SPEC
    local_host(world, rclone_remote="mine,root_folder_id=root")
    assert drive_check.mac_spec(world.repo()) == "mine,root_folder_id=root:projects/fixture"
    local_host(world, rclone_remote="mine", drive_root="projects/fixture")
    assert drive_check.mac_spec(world.repo()) == "mine:"
    local_host(world, rclone_remote="mine", drive_root="projects")
    assert drive_check.mac_spec(world.repo()) == "mine:fixture"
    local_host(world, rclone_remote="mine", drive_root="projects/other")
    with pytest.raises(SystemExit):
        drive_check.mac_spec(world.repo())


def test_a_folder_that_is_not_there_names_the_fix(monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    def not_found(argv: list[str], **_kw: object) -> subprocess.CompletedProcess[str]:
        return subprocess.CompletedProcess(argv, 3, "", "error listing: directory not found")

    monkeypatch.setattr(processes, "runner", SimpleNamespace(run=not_found))
    with pytest.raises(SystemExit):
        drive_check.listing("gdrive:projects/fixture")
    said = "".join(capsys.readouterr())
    assert "storage --gdrive` with no SPEC" in said


def drive_tree(root: Path) -> Path:
    def put(rel: str, size: int = 10, text: str | None = None) -> None:
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text.encode() if text is not None else b"x" * size)

    put("asset.json", text=json.dumps({"designation": "keep", "budget_gib": 1e-9}))
    for n in ("thing", "thing-r2", "thing-r3", "thing-r4"):
        put(f"layers/thing/{n}/data")
    for n in ("v1", "v2"):
        put(f"models/m/{n}/w")
    put("jobs/j/outputs/1/out")
    lease = {"designation": "scratch", "lease": {"until": "2000-01-01"}}
    put("jobs/j/outputs/1/asset.json", text=json.dumps(lease))
    put("projects/fixture/stray")
    put("kept/data")
    put("kept/asset.json", text=json.dumps({"designation": "keep", "record": "this"}))
    return root


def test_the_report_from_one_listing(world, runner, tmp_path: Path, capsys) -> None:  # type: ignore[no-untyped-def]
    about = {"used": 2**30, "free": 2**31, "trashed": 2**29}
    tree = drive_tree(tmp_path / "drive")
    twice = ("layers/thing", "layers/thing/thing-r2", "kept/data")
    fake = runner(drive_answer(tree, SPEC, about, twice))
    assert storage.storage(world.repo(), gdrive="", as_json=True) == 1
    got = json.loads(capsys.readouterr().out)
    found = {(f["rule"], f["path"]): f["message"] for f in got["findings"]}
    assert got["account"] == about
    assert ("storage-over-budget", ".") in found
    assert "1 name(s) inside" in found[("storage-same-name", "layers/thing")]
    assert found[("storage-same-name", "kept/data")].startswith("2 files share this name")
    assert ("storage-same-name", "layers/thing/thing-r2") not in found
    old = found[("storage-old-versions", "layers/thing")]
    assert "current thing-r4, previous thing-r3" in old and "thing, thing-r2" in old
    assert ("storage-old-versions", "models/m") not in found  # current and previous only
    assert ("storage-nested-copy", "projects/fixture") in found
    assert ("storage-lease-expired", "jobs/j/outputs/1") in found
    assert not any(rule == "storage-keep-unbounded" for rule, _ in found)  # keep is for Drive
    assert [c[1] for c in fake.calls].count("lsjson") == 1
    assert {c[1] for c in fake.calls} == {"lsjson", "copy", "about"}  # reads only

    assert storage.storage(world.repo(), gdrive="") == 1
    out = capsys.readouterr().out
    assert "account: 1.0 GiB used, 2.0 GiB free, 0.5 GiB trashed" in out
    assert "job outputs past their lease: 1 folder(s)" in out and "repo total:" in out
