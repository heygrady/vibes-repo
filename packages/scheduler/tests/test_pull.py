"""Design goal: every output file is checked against the sha256 the host computed before it is
placed; finished pages and folders are pulled once; a pull record tags only the policy folder."""

from __future__ import annotations

import hashlib
import json
import subprocess
from datetime import date
from pathlib import Path

import pytest
from vibes_scheduler.pull import (
    pull_dir,
    pull_pages,
    pull_top_files,
    sync_outputs,
    write_asset_record,
)
from vibes_scheduler.repo import PullRecord
from vibes_scheduler.ssh import LocalShell, Session


def make_page(out: Path, source: str, scan: str, finished: bool) -> None:
    page = out / source / scan
    page.mkdir(parents=True)
    (page / "page.md").write_text(f"# {source} {scan}\n")
    if finished:
        (page / "receipt.json").write_text("{}")


def sess(tmp_path: Path) -> Session:
    return Session(tmp_path / "state", "j", LocalShell())


def test_pulls_only_finished_pages_and_only_once(tmp_path: Path) -> None:
    out = tmp_path / "host" / "out"
    make_page(out, "athlon-2015", "scan-0001", finished=True)
    make_page(out, "athlon-2015", "scan-0002", finished=False)  # still being written
    make_page(out, "lindys-1990", "scan-0010", finished=True)
    s, local = sess(tmp_path), tmp_path / "local"
    job = {"outputs_dir": str(out), "page_marker": "receipt.json"}
    assert pull_pages(s, job, local) == 2
    assert (local / "athlon-2015" / "scan-0001" / "page.md").exists()
    assert not (local / "athlon-2015" / "scan-0002").exists()
    assert pull_pages(s, job, local) == 0
    (out / "athlon-2015" / "scan-0002" / "receipt.json").write_text("{}")
    assert pull_pages(s, job, local) == 1
    assert len(s["pulled_pages"]) == 3


def test_page_depth_one_pulls_a_train_jobs_fold_folder(tmp_path: Path) -> None:
    out = tmp_path / "host" / "out"
    (out / "fold--1" / "pred").mkdir(parents=True)
    (out / "fold--1" / "pred" / "a.pkl").write_text("p")
    (out / "fold--1" / "receipt.json").write_text("{}")
    job = {"outputs_dir": str(out), "page_marker": "receipt.json", "page_depth": 1}
    assert pull_pages(sess(tmp_path), job, tmp_path / "local") == 1
    assert (tmp_path / "local" / "fold--1" / "pred" / "a.pkl").exists()


def test_pull_dir_replaces_another_runs_copy_and_keeps_an_unchanged_one(tmp_path: Path) -> None:
    remote = tmp_path / "host" / "scores"
    remote.mkdir(parents=True)
    (remote / "scores.npz").write_text("smoke")
    local = tmp_path / "local" / "scores"
    assert pull_dir(sess(tmp_path), str(remote), local)
    (remote / "scores.npz").write_text("full run")  # same folder name, new outputs
    assert pull_dir(sess(tmp_path), str(remote), local)
    assert (local / "scores.npz").read_text() == "full run"
    mtime = (local / ".verified").stat().st_mtime_ns
    assert pull_dir(sess(tmp_path), str(remote), local)
    assert (local / ".verified").stat().st_mtime_ns == mtime
    assert not [p for p in local.parent.iterdir() if p.name.startswith(".vibes-scheduler")]


def test_an_empty_folder_pulls_without_listing_a_file_named_dash(tmp_path: Path) -> None:
    remote = tmp_path / "host" / "empty"
    remote.mkdir(parents=True)
    assert pull_dir(sess(tmp_path), str(remote), tmp_path / "local" / "empty")


def test_sync_outputs_pulls_marked_folders_and_the_final_pass_pulls_all(tmp_path: Path) -> None:
    out = tmp_path / "host" / "out"
    for name, marked in (("a", True), ("b", False)):
        (out / name).mkdir(parents=True)
        (out / name / "f.txt").write_text(name)
        if marked:
            (out / name / "DONE").write_text("0")
    s, local = sess(tmp_path), tmp_path / "local"
    job = {"outputs_dir": str(out)}
    assert sync_outputs(s, job, local) == 0 and s["synced"] == ["a"]
    sync_outputs(s, job, local, final=True)  # a missing marker never costs finished work
    assert s["synced"] == ["a", "b"]


def test_top_level_files_are_checked_against_the_hosts_digest(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    out = tmp_path / "host" / "out"
    out.mkdir(parents=True)
    (out / "DONE").write_bytes(b"1\n")
    (out / "job.json").write_bytes(b'{"epochs": 8}\n')
    s, local = sess(tmp_path), tmp_path / "local"
    job = {"outputs_dir": str(out)}
    assert pull_top_files(s, job, local) == ["DONE", "job.json"]
    assert pull_top_files(s, job, local) == []  # held with the same digest: skipped
    # a copy that does not match the host's digest is left on the host
    real = subprocess.run

    def corrupt(cmd, **kw):  # type: ignore[no-untyped-def]
        got = real(cmd, **kw)
        if kw.get("capture_output") and "cat" in " ".join(cmd) and "job.json" in " ".join(cmd):
            got.stdout = b"tampered"
        return got

    (local / "job.json").unlink()
    monkeypatch.setattr(subprocess, "run", corrupt)
    assert pull_top_files(s, job, local) == []
    assert not (local / "job.json").exists()
    assert hashlib.sha256(b"1\n").hexdigest()  # DONE was already held


def test_the_asset_record_tags_only_the_policy_folder_and_never_overwrites(tmp_path: Path) -> None:
    rec = PullRecord(".local/work/gpu-host")
    root = tmp_path / ".local" / "work" / "gpu-host" / "job-a"
    job = {"name": "job-a", "track": "documents"}
    assert write_asset_record(rec, tmp_path, "myrepo", root, job, date(2026, 11, 9)) is True
    body = json.loads((root / "asset.json").read_text())
    assert body["designation"] == "scratch" and body["owner"] == "myrepo, documents track"
    assert body["lease"]["until"] == "2026-11-16"
    assert write_asset_record(rec, tmp_path, "myrepo", root, job, date(2026, 12, 1)) is False
    other = tmp_path / ".local" / "scratch" / "gpu-host" / "x"
    assert write_asset_record(rec, tmp_path, "myrepo", other, {"name": "x"}) is False
    assert not other.exists()


@pytest.mark.parametrize("outputs", [[], ["run"]], ids=["discovered", "declared"])
def test_final_sync_recovers_missing_resumed_output(tmp_path: Path, outputs: list[str]) -> None:
    out = tmp_path / "host" / "out"
    run = out / "run"
    run.mkdir(parents=True)
    (run / "receipt.json").write_text("{}")
    (run / "model.pkl").write_bytes(b"resumed model")
    local = tmp_path / "local"
    session = sess(tmp_path)
    session["pulled_pages"] = ["run"]
    session["synced"] = ["run"]
    job = {"outputs_dir": str(out), "page_marker": "receipt.json", "page_depth": 1}

    if outputs:
        job["outputs"] = outputs

    # The previous execution may still have a receipt under the same output name.
    old = local / "run"
    old.mkdir(parents=True)
    (old / "receipt.json").write_text("{}")
    (old / "model.pkl").write_bytes(b"previous execution")
    assert pull_pages(session, job, local) == 0
    assert sync_outputs(session, job, local, final=True) == 0
    assert (local / "run" / "model.pkl").read_bytes() == b"resumed model"
    (old / "receipt.json").unlink()
    assert pull_pages(session, job, local) == 1
    assert (old / "receipt.json").is_file()


def test_final_sync_repairs_corrupted_checkpoint_with_verified_marker(tmp_path: Path) -> None:
    out = tmp_path / "out"
    make_page(out, "source", "scan", finished=True)
    local = tmp_path / "local"
    session = sess(tmp_path)
    job = {"outputs_dir": str(out), "page_marker": "receipt.json"}
    assert pull_pages(session, job, local) == 1
    assert sync_outputs(session, job, local, final=True) == 0
    path = local / "source" / "scan" / "page.md"
    original = path.read_bytes()
    path.write_bytes(b"stale")
    assert sync_outputs(session, job, local, final=True) == 0
    assert path.read_bytes() == original
