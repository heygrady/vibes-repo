"""Design goal: on a real shell, the storage doctor stages its helper and walks the host with
the host's `python3`, `--fix` deletes expired scratch through the safe delete (logged in the
host's cleanup file), and `host rm` lists the links under the root with plain `find` and `sh`
(GNU or BSD) and keeps a folder something links into."""

from __future__ import annotations

import json
import os
from pathlib import Path

from vibes_scheduler import storage
from vibes_scheduler.safe_delete import host_rm
from vibes_scheduler.ssh import Session

from .conftest import CheckedShell


def test_the_doctor_walks_and_fixes_on_a_real_shell(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root: Path = world.host_root
    old = root / "shared" / "old"
    old.mkdir(parents=True)
    (old / "f").write_text("x" * 5000)
    (old / "asset.json").write_text(
        json.dumps({"designation": "scratch", "lease": {"until": "2000-01-01"}})
    )
    (root / "orphan").mkdir()
    assert storage.storage(world.repo(), remote=CheckedShell()) == 1
    out = capsys.readouterr().out
    assert "RED storage-undesignated: orphan" in out and "storage-lease-expired: shared/old" in out
    storage.storage(world.repo(), fix=True, remote=CheckedShell())
    assert not old.exists() and (root / "orphan").exists()
    log = next(root.glob("cleanup-*.txt")).read_text()
    assert f"removed {old}" in log and "scratch lease ended 2000-01-01" in log


def test_host_rm_keeps_a_linked_folder(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root: Path = world.host_root
    for name in ("release", "junk"):
        (root / "shared" / name).mkdir(parents=True)
        (root / "shared" / name / "f").write_text("x")
    (root / "runs" / "a").mkdir(parents=True)
    os.symlink("../../shared/release/f", root / "runs" / "a" / "link")  # relative: resolved
    sess = Session(world.repo_root / ".local" / "state", "t", CheckedShell())
    rc = host_rm(sess, world.repo().host(), ["shared/release", "shared/junk"], why="selftest")
    assert rc == 1 and (root / "shared" / "release").exists()
    assert not (root / "shared" / "junk").exists()
    assert "a product lives here" in capsys.readouterr().out
