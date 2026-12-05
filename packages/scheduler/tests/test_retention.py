"""Design goal: `clean --older-than` deletes only finished runs past the age that are proven
pulled, lists every other run with the reason, and never touches an active or young one."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

import pytest
from vibes_scheduler import LocalShell
from vibes_scheduler.retention import clean_old, parse_age


def make_run(root: Path, name: str, *, done: bool = True, marker: bool = False, days: float = 10,
             slurm: str | None = None) -> Path:  # fmt: skip
    run = root / "runs" / name
    run.mkdir(parents=True)
    if done:
        (run / "DONE").write_text("0\n")
        old = time.time() - days * 86400
        os.utime(run / "DONE", (old, old))
    if marker:
        (run / "PULLED").write_text("abc\n")
    if slurm:
        (run / "SLURM_JOB").write_text(slurm)
    return run


def test_parse_age() -> None:
    assert parse_age("7d") == 7 * 1440 and parse_age("36h") == 2160 and parse_age("2w") == 20160
    with pytest.raises(SystemExit):
        parse_age("soon")


def test_only_old_finished_proven_runs_go(world, capsys) -> None:  # type: ignore[no-untyped-def]
    h = world.host_root
    gone = make_run(h, "proven", marker=True)
    recorded = make_run(h, "recorded")
    (world.repo_root / ".local" / "state").mkdir(parents=True, exist_ok=True)
    (world.repo_root / ".local/state/host-box-recorded.json").write_text(
        json.dumps({"synced": ["part-1"]})
    )
    unproven = make_run(h, "unproven")
    unfinished = make_run(h, "unfinished", done=False, marker=True)
    young = make_run(h, "young", days=1, marker=True)
    active = make_run(h, "active", done=False, marker=True, slurm="42")
    squeue = world.bin / "squeue"
    squeue.write_text("#!/bin/bash\necho 42\n")  # job 42 is queued
    assert clean_old(world.repo(), "7d", remote=LocalShell()) == 0
    out = capsys.readouterr().out
    assert not gone.exists() and not recorded.exists()
    assert unproven.exists() and unfinished.exists() and young.exists() and active.exists()
    assert "not deleted: unproven" in out and "not deleted: unfinished" in out


def test_a_queued_run_is_kept_even_with_done_and_marker(world) -> None:  # type: ignore[no-untyped-def]
    run = make_run(world.host_root, "requeued", marker=True, slurm="42")
    (world.bin / "squeue").write_text("#!/bin/bash\necho 42\n")
    clean_old(world.repo(), "7d", remote=LocalShell())
    assert run.exists()


def test_an_unreadable_queue_deletes_nothing(world) -> None:  # type: ignore[no-untyped-def]
    run = make_run(world.host_root, "proven", marker=True)
    (world.bin / "squeue").write_text("#!/bin/bash\nexit 1\n")
    with pytest.raises(SystemExit):
        clean_old(world.repo(), "7d", remote=LocalShell())
    assert run.exists()


def test_dry_run_deletes_nothing(world) -> None:  # type: ignore[no-untyped-def]
    run = make_run(world.host_root, "proven", marker=True)
    clean_old(world.repo(), "7d", remote=LocalShell(), dry_run=True)
    assert run.exists()
