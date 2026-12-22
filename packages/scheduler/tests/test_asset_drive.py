"""Design goal: an asset moves between a host and Drive without the Mac, and a replica is marked
verified only when it is exactly its manifest; a version on Drive without a manifest does not
count, and one that exists is never overwritten with other content."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
from vibes_scheduler import asset_drive, asset_host, assets
from vibes_scheduler.repo import Host
from vibes_store import drive

from .conftest import FakeRemote

REL = "assets/corpus/v1"


def set_registry(world, entries) -> None:  # type: ignore[no-untyped-def]
    path = world.repo_root / "assets.json"
    path.write_text(json.dumps({**json.loads(path.read_text()), "assets": entries}))


def replica(home: Path, text: str = "a") -> Path:
    dest = home / "corpus/v1"
    (dest / "b").mkdir(parents=True)
    (dest / "a.txt").write_text(text)
    (dest / "b/c.txt").write_text("c")
    (dest / "MANIFEST.sha256").write_text(assets.build_manifest(dest, []))
    (dest / "VERIFIED").write_text("t\n")
    return dest


@pytest.fixture
def root(tmp_path: Path) -> drive.MountVolume:
    (tmp_path / "drive/other").mkdir(parents=True)
    return drive.MountVolume(tmp_path / "drive")


def test_a_replica_goes_to_drive_and_comes_back_verified_on_another_host(tmp_path, root) -> None:  # type: ignore[no-untyped-def]
    dest = replica(tmp_path / "one")
    assert asset_host.publish(root, REL, dest) == 0
    assert not root.exists(f"{REL}/VERIFIED")  # this host's mark stays here
    assert (dest / "a.txt").read_text() == "a"
    other = tmp_path / "two/corpus/v1"
    assert asset_host.fetch(root, REL, other) == 0
    assert (other / "b/c.txt").read_text() == "c" and (other / "VERIFIED").exists()
    assert not os.access(other / "a.txt", os.W_OK)
    assert asset_host.publish(root, REL, dest) == 0  # again: nothing to do


def test_a_version_never_changes_on_drive(tmp_path, root) -> None:  # type: ignore[no-untyped-def]
    asset_host.publish(root, REL, replica(tmp_path / "one"))
    assert asset_host.publish(root, REL, replica(tmp_path / "two", "changed")) == 1
    assert root.read_bytes(f"{REL}/a.txt") == b"a"


@pytest.mark.parametrize("damage", ["content", "extra"])
def test_a_damaged_copy_is_never_marked_verified(tmp_path, root, damage) -> None:  # type: ignore[no-untyped-def]
    asset_host.publish(root, REL, replica(tmp_path / "one"))
    root.write_bytes(f"{REL}/{'a.txt' if damage == 'content' else 'x.txt'}", b"z")
    other = tmp_path / "two/corpus/v1"
    assert asset_host.fetch(root, REL, other) == 1
    assert not other.exists()


def test_a_version_without_a_manifest_is_not_on_drive(tmp_path, root) -> None:  # type: ignore[no-untyped-def]
    root.write_bytes(f"{REL}/a.txt", b"a")
    assert asset_host.fetch(root, REL, tmp_path / "two/corpus/v1") == asset_host.NOT_ON_DRIVE


def test_a_missing_replica_is_fetched_and_what_drive_lacks_stays_missing(world) -> None:  # type: ignore[no-untyped-def]
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["rclone_remote"] = "gdrive"
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    set_registry(world, {"corpus": {"source": "x"}, "gone": {"source": "y"}})
    remote = FakeRemote().reply("mkdir -p")
    remote.reply("fetch-corpus-v1", 0, "[assets] fetched\nrc=0\n")
    remote.reply("fetch-gone-v2", 0, "[assets] no complete copy\nrc=5\n")
    left = asset_drive.fetch_missing(world.repo(), "box", remote, ["corpus@v1", "gone@v2"])
    assert left == ["gone@v2"]
    sent = next(c for c in remote.calls if "fetch-corpus-v1" in c)
    assert "sbatch --wait" in sent and "rclone:gdrive:projects/fixture" in sent
    assert "--time=180 --time-min=15 " in sent  # Slurm may fit it before a waiting big job
    remote.reply("publish-corpus-v1", 0, "[assets] published\nrc=0\n")
    assert asset_drive.move(world.repo(), "publish", "corpus", "v1", "box", remote) == 0
    assert "--time-min=$(awk" in remote.calls[-1]  # sized from its manifest
    bare = Host("bare", "u@b", "/r", (), {})
    assert not asset_drive.reachable(bare)


def test_an_asset_that_would_cross_the_free_floor_is_not_fetched(
    tmp_path, root, monkeypatch
) -> None:  # type: ignore[no-untyped-def]
    source = replica(tmp_path / "a")
    assert asset_host.publish(root, "assets/x/v1", source) == 0
    monkeypatch.setenv("DISK_FLOOR_GIB", "1000000")
    assert asset_host.fetch(root, "assets/x/v1", tmp_path / "b/v1") == 1
    assert not (tmp_path / "b/v1").exists() and not (tmp_path / "b/v1.from-drive").exists()
