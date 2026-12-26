"""docs/cache.md, "Filing what was written here": `file --unfiled` files what is only in the cache
folder, whole new folders as one unit, waits for what is being written, never replaces a file on
Drive, and leaves ROMs and excluded paths. What is added beside a pack comes back with `fetch`."""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

import pytest
from vibes_store import cache as vc
from vibes_store import cache_pack
from vibes_store.cache_fetch import missing

from .test_cache import Rig, write

HOUR = 3600


def rig_at(tmp_path: Path, budget_gib: float = 1.0, **declared: object) -> Rig:
    rig = Rig(tmp_path.resolve(), budget_gib)
    if declared:
        path = rig.repo / "storage/homes.json"
        body = json.loads(path.read_text())
        body["cache"].update(declared)
        path.write_text(json.dumps(body))
        rig.cache = vc.Cache(
            rig.repo, run=rig.drive, now=lambda: rig.clock, opened=lambda: rig.opened,
            say=lambda _: None, tar=rig.cache.tar,
        )  # fmt: skip
    return rig


def put(rig: Rig, files: dict[str, str], age_h: float = 24) -> None:
    """Write into `.archive`, last written `age_h` before the rig's clock."""
    write(rig.repo / ".archive", files)
    for rel in files:
        when = rig.clock - age_h * HOUR
        os.utime(rig.repo / ".archive" / rel, (when, when))


def on_drive(rig: Rig) -> list[str]:
    root = rig.drive.root
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file())


def keys(rows: list) -> list[str]:  # type: ignore[type-arg]
    return [r[0] for r in rows]


def test_a_new_folder_goes_whole_and_single_files_go_alone(tmp_path: Path) -> None:
    rig = rig_at(tmp_path)
    put(rig, {"stats/2025/a": "a", "stats/2025/sub/b": "b", "stats/loose": "c", "top": "d"})
    out = vc.file_unfiled(rig.cache)
    assert keys(out.filed) == ["stats/2025", "stats", ""] and not out.failed
    assert on_drive(rig) == [
        "stats/2025/a", "stats/2025/asset.json", "stats/2025/sub/b", "stats/loose", "top",
    ]  # fmt: skip
    now = vc.status(rig.cache)
    assert (now.only_here, now.changed) == (0, 0)
    assert vc.file_unfiled(rig.cache).filed == []  # nothing twice


def test_what_is_still_written_or_open_waits(tmp_path: Path) -> None:
    rig = rig_at(tmp_path)
    put(rig, {"s/new/a": "a"})
    put(rig, {"s/new/b": "b"}, age_h=1)
    put(rig, {"s/open/a": "a"})
    rig.opened = f"n{rig.cache.dir}/s/open/a\n"
    out = vc.file_unfiled(rig.cache)
    assert out.filed == [] and keys(out.waiting) == ["s/new/a", "s/new/b", "s/open/a"]
    assert on_drive(rig) == []
    assert keys(vc.file_unfiled(rig.cache, idle_s=0).filed) == ["s/new"]
    rig.opened = ""
    with pytest.raises(vc.CacheError, match="open files"):
        vc.file_unfiled(rig.cache)


def test_a_changed_file_is_kept_and_drive_keeps_its_own(tmp_path: Path) -> None:
    rig = rig_at(tmp_path)
    write(rig.drive.root, {"s/y/old": "drive", "s/y/fetched": "one"})
    vc.fetch(rig.cache, ".archive/s/y/fetched")
    put(rig, {"s/y/fetched": "rewritten", "s/y/old": "mine", "s/y/new": "n"})
    out = vc.file_unfiled(rig.cache)
    assert keys(out.changed) == ["s/y/fetched", "s/y/old"] and not out.failed
    assert keys(out.filed) == ["s/y"] and (rig.drive.root / "s/y/new").read_text() == "n"
    assert (rig.drive.root / "s/y/old").read_text() == "drive"
    assert (rig.drive.root / "s/y/fetched").read_text() == "one"
    now = vc.status(rig.cache)
    assert (now.changed, now.changed_bytes, now.only_here) == (2, 13, 0)
    assert keys(vc.file_unfiled(rig.cache).changed) == ["s/y/fetched", "s/y/old"]


def test_one_failing_unit_does_not_stop_the_others(tmp_path: Path) -> None:
    rig = rig_at(tmp_path)
    put(rig, {"s/bad/a": "a", "s/good/a": "a"})
    (rig.repo / ".archive/s/bad/link").symlink_to("a")
    out = vc.file_unfiled(rig.cache)
    assert keys(out.failed) == ["s/bad"] and keys(out.filed) == ["s/good"]


def test_roms_and_excluded_paths_are_never_filed(tmp_path: Path) -> None:
    rig = rig_at(tmp_path, exclude=["private", "*.iso"])
    put(rig, {"s/n/a": "a", "s/n/game.NES": "rom", "s/private/k": "k", "s/n/disc.iso": "d"})
    out = vc.file_unfiled(rig.cache)
    assert keys(out.excluded) == ["s/n/disc.iso", "s/n/game.NES", "s/private/k"]
    assert on_drive(rig) == ["s/n/a", "s/n/asset.json"]
    now = vc.status(rig.cache)
    assert (now.excluded, now.only_here) == (3, 0)
    with pytest.raises(vc.CacheError, match="never for Drive"):
        vc.file(rig.cache, ".archive/s/n/game.NES")


def test_a_dry_run_uploads_and_records_nothing(tmp_path: Path) -> None:
    rig = rig_at(tmp_path)
    write(rig.drive.root, {"s/y/old": "drive"})
    put(rig, {"s/y/old": "mine", "s/y/new": "n", "s/z/a": "a"})
    out = vc.file_unfiled(rig.cache, dry_run=True)
    assert keys(out.filed) == ["s/y", "s/z"] and keys(out.changed) == ["s/y/old"]
    assert on_drive(rig) == ["s/y/old"] and vc.status(rig.cache).only_here == 3


@pytest.mark.parametrize("name", ["week-18", "d/more"])
def test_a_new_file_beside_a_pack_comes_back_with_fetch(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, name: str
) -> None:
    monkeypatch.setattr(cache_pack, "PACK_FILES", 3)
    rig = rig_at(tmp_path)
    put(rig, {"y/2025/w1": "a", "y/2025/w2": "bb", "y/2025/d/w3": "ccc"})
    vc.file_unfiled(rig.cache)
    packed = on_drive(rig)
    assert "y/2025/_pack.json" in packed and len(packed) == 3
    put(rig, {f"y/2025/{name}": "new"})
    out = vc.file_unfiled(rig.cache)
    assert not out.failed and on_drive(rig) == sorted([*packed, f"y/2025/{name}"])
    shutil.rmtree(rig.repo / ".archive/y")
    (rig.cache.state_dir / "state.json").unlink()
    got = rig.repo / ".archive/y/2025"
    vc.fetch(rig.cache, ".archive/y/2025/d")  # in the pack: that folder, an addition too
    assert {p.name for p in got.rglob("*") if p.is_file()} == {
        "w3",
        *(["more"] if "/" in name else []),
    }
    vc.fetch(rig.cache, ".archive/y/2025")
    assert {p: (got / p).read_text() for p in ("w1", "d/w3", name)} == {
        "w1": "a", "d/w3": "ccc", name: "new",
    }  # fmt: skip


def test_a_packed_file_rewritten_is_changed_not_added(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cache_pack, "PACK_FILES", 2)
    rig = rig_at(tmp_path)
    write(rig.repo / ".archive/y/2025", {"w1": "a", "w2": "b"})
    vc.file(rig.cache, ".archive/y/2025")
    (rig.cache.state_dir / "state.json").unlink()
    put(rig, {"y/2025/w1": "other", "y/2025/w2": "b"})
    out = vc.file_unfiled(rig.cache)
    assert keys(out.changed) == ["y/2025/w1"] and keys(out.filed) == ["y/2025"]  # w2 is the same
    with pytest.raises(vc.CacheError, match="new path"):
        vc.file(rig.cache, ".archive/y/2025")


def test_after_eviction_a_folder_that_lost_a_part_says_so(tmp_path: Path) -> None:
    rig = rig_at(tmp_path, budget_gib=0)
    put(rig, {"s/done/a": "a"})
    put(rig, {"s/busy": "b"}, age_h=1)
    vc.file_unfiled(rig.cache)
    assert vc.evict(rig.cache).removed  # written a day ago: it may go the same night
    assert not (rig.repo / ".archive/s/done").exists()
    assert (rig.repo / ".archive/s/busy").exists()
    assert vc.missing(rig.repo / ".archive/s", repo=rig.repo) is not None


def test_the_command_takes_paths_or_unfiled(tmp_path: Path) -> None:
    rig_at(tmp_path)
    for argv in (["file"], ["file", "x", "--unfiled"], ["file", "x", "--dry-run"]):
        with pytest.raises(SystemExit):
            vc.main(["--repo", str(tmp_path / "repo"), *argv])


def test_filing_several_goes_on_past_one_that_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    rig = rig_at(tmp_path)
    put(rig, {"runs/a/out": "a", "runs/c/out": "c"})
    monkeypatch.setattr(vc, "Cache", lambda _repo: rig.cache)
    assert vc.main(["file", ".archive/runs/a", ".archive/runs/b", ".archive/runs/c"]) == 1
    said = capsys.readouterr()
    assert [line.rsplit("/", 1)[-1] for line in said.out.splitlines()] == ["a", "c"]
    assert said.err.startswith("failed: .archive/runs/b: ")
    assert {"runs/a/out", "runs/c/out"} <= set(on_drive(rig))


def test_a_folder_with_another_home_on_drive_is_read_and_filed_there(tmp_path: Path) -> None:
    rig = rig_at(tmp_path, elsewhere={"inputs": "assets/inputs", "inputs/old": "retired"})
    write(rig.drive.root, {"assets/inputs/v1/a": "a", "retired/b": "b"})
    assert (vc.fetch(rig.cache, ".archive/inputs/v1") / "a").read_text() == "a"
    assert (vc.fetch(rig.cache, ".archive/inputs/old") / "b").read_text() == "b"
    put(rig, {"inputs/v2/c": "c", "inputs/v1/later": "d"})
    assert not vc.file_unfiled(rig.cache).failed
    there = [k for k in on_drive(rig) if not k.endswith("asset.json")]
    assert there == [
        "assets/inputs/v1/a",
        "assets/inputs/v1/later",
        "assets/inputs/v2/c",
        "retired/b",
    ]


def test_a_folder_made_by_writing_into_it_is_not_taken_for_whole(tmp_path: Path) -> None:
    rig = rig_at(tmp_path, elsewhere={"inputs": "assets/inputs"})
    write(rig.drive.root, {"rounds/r1/a": "a", "rounds/r2/b": "b", "assets/inputs/v1/c": "c"})
    write(rig.drive.root, {"packed/old/_pack.json": "{}", "packed/old/_pack-1.tar.zst": "x"})
    put(rig, {"rounds/r3/new": "n", "inputs/v2/new": "n", "packed/new": "n", "fresh/one": "n"})
    folders = ["rounds", "inputs", "packed", "fresh"]
    say = [missing(rig.cache, f".archive/{f}") is not None for f in folders]
    assert say == [False] * 4  # no list of Drive yet: it cannot know
    assert vc.refresh(rig.cache) == 5
    say = [missing(rig.cache, f".archive/{f}") is not None for f in folders]
    assert say == [True, True, True, False]
    assert missing(rig.cache, ".archive/rounds/r3") is None
    assert missing(rig.cache, ".archive/rounds/r3/new") is None
    vc.fetch(rig.cache, ".archive/rounds/r1")
    vc.fetch(rig.cache, ".archive/rounds/r2")
    assert missing(rig.cache, ".archive/rounds") is None  # every file Drive has is here
