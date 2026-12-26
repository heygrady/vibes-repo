"""docs/cache.md, "Many small files": a fetch of a path in a packed folder brings that path only,
and the pack is downloaded once for the next ones."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

import pytest
from vibes_store import cache as vc
from vibes_store import cache_file, cache_pack
from vibes_store.cache_base import hash_tree
from vibes_store.cache_fetch import missing
from vibes_store.errors import StoreError

from .test_cache import Rig, write


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    """Thirty rounds of ten answers, filed as one pack; nothing of them here."""
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    rounds = rig.repo / ".archive/rounds"
    write(rounds, {f"r{n // 10}/{n}": f"answer {n}" for n in range(300)})
    vc.file(rig.cache, ".archive/rounds")
    shutil.rmtree(rounds)
    with rig.cache.state() as state:
        state["entries"].clear()
        rig.cache.save(state)
    rig.drive.verbs.clear()
    return rig


def here(rig: Rig) -> list[str]:
    rounds = rig.repo / ".archive/rounds"
    files = (p for p in rounds.rglob("*") if p.is_file() and p.name != "asset.json")
    return sorted(p.relative_to(rounds).as_posix() for p in files)


def packs(rig: Rig) -> list[Path]:
    return list((rig.cache.state_dir / "packs").glob("*"))


def test_only_the_path_asked_for_comes_and_the_folder_above_is_not_whole(rig: Rig) -> None:
    got = vc.fetch(rig.cache, ".archive/rounds/r2")
    assert here(rig) == [f"r2/{n}" for n in range(20, 30)]
    assert (got / "25").read_text() == "answer 25"
    assert missing(rig.cache, ".archive/rounds/r2") is None
    assert "fetch .archive/rounds`" in (missing(rig.cache, ".archive/rounds") or "")
    assert "fetch .archive/rounds/r3`" in (missing(rig.cache, ".archive/rounds/r3") or "")
    vc.fetch(rig.cache, ".archive/rounds/r2")  # again: still only this one
    vc.fetch(rig.cache, ".archive/rounds/r2/21")
    assert len(here(rig)) == 10


def test_one_file_of_a_pack(rig: Rig) -> None:
    assert vc.fetch(rig.cache, ".archive/rounds/r0/7").read_text() == "answer 7"
    assert here(rig) == ["r0/7"]
    with pytest.raises(vc.CacheError, match="holds no"):
        vc.fetch(rig.cache, ".archive/rounds/r0/nothing")


def test_the_next_paths_of_a_pack_download_nothing_more(rig: Rig) -> None:
    for n in range(4):
        vc.fetch(rig.cache, f".archive/rounds/r{n}")
    assert rig.drive.verbs.count("copyto") == 1
    vc.fetch(rig.cache, ".archive/rounds")  # then the whole folder, over the parts
    assert len(here(rig)) == 300 and missing(rig.cache, ".archive/rounds") is None
    assert rig.drive.verbs.count("copyto") == 2  # the second is the folder's asset.json
    assert [k for k in rig.cache.load()["entries"]] == ["rounds"]


def test_a_command_that_names_several_paths_reads_the_pack_once(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    opened: list[tuple[str, ...]] = []
    tar = rig.cache.tar
    rig.cache.tar = lambda *args, **kw: (opened.append(args[4:]), tar(*args, **kw))[1]
    monkeypatch.setattr(vc, "Cache", lambda repo: rig.cache)
    names = [f".archive/rounds/r{n}" for n in range(5)]
    assert vc.main(["fetch", *names, ".archive/rounds/r3/31"]) == 0
    assert here(rig) == sorted(f"r{n // 10}/{n}" for n in range(50))
    assert [sorted(o) for o in opened] == [["r0", "r1", "r2", "r3", "r4"]]
    assert sorted(rig.cache.load()["entries"]) == [f"rounds/r{n}" for n in range(5)]
    assert vc.main(["fetch", *names]) == 0 and len(opened) == 1  # all here


def test_one_wrong_path_names_itself_and_the_others_came(
    rig: Rig, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(vc, "Cache", lambda repo: rig.cache)
    assert vc.main(["fetch", ".archive/rounds/r1", ".archive/rounds/r2", ".archive/rounds/no"])
    assert len(here(rig)) == 20 and "holds no no" in capsys.readouterr().err


def test_a_name_tar_would_read_as_a_pattern(rig: Rig) -> None:
    write(rig.repo / ".archive/odd", {f"a[{n % 3}]/{n}": f"{n}" for n in range(300)})
    vc.file(rig.cache, ".archive/odd")
    shutil.rmtree(rig.repo / ".archive/odd")
    with rig.cache.state() as state:
        state["entries"].clear()
        rig.cache.save(state)
    assert (vc.fetch(rig.cache, ".archive/odd/a[1]") / "4").read_text() == "4"
    assert [p.name for p in (rig.repo / ".archive/odd").iterdir()] == ["a[1]"]


def test_a_kept_pack_goes_when_unused_and_a_large_one_is_never_kept(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    vc.fetch(rig.cache, ".archive/rounds/r1")
    assert len(packs(rig)) == 1
    rig.clock += cache_pack.KEEP_S + 1
    vc.evict(rig.cache)
    assert not packs(rig)
    monkeypatch.setattr(cache_pack, "KEEP_BYTES", 10)
    vc.fetch(rig.cache, ".archive/rounds/r2")
    assert not packs(rig) and len(here(rig)) == 20


def test_evict_lets_a_part_go_and_keeps_a_changed_file_of_it(rig: Rig) -> None:
    for n in (1, 2):
        vc.fetch(rig.cache, f".archive/rounds/r{n}")
    (rig.repo / ".archive/rounds/r2/25").write_text("mine")
    rig.clock += 24 * 3600
    vc.evict(rig.cache)
    assert here(rig) == ["r2/25"]


def test_a_reader_of_many_parts_gets_one_command_for_those_not_here(rig: Rig) -> None:
    names = [f".archive/rounds/r{n}" for n in range(3)]
    line = vc.missing_of(names, repo=rig.repo) or ""
    assert line.startswith("3 paths") and line.endswith(f"fetch {' '.join(names)}`")
    vc.fetch(rig.cache, names[0])
    vc.fetch(rig.cache, names[1])
    assert vc.missing_of(names, repo=rig.repo) == missing(rig.cache, names[2])
    assert vc.missing_of(names[:2], repo=rig.repo) is None


def test_a_folder_that_lacks_one_file_takes_that_one_from_the_pack(rig: Rig) -> None:
    vc.fetch(rig.cache, ".archive/rounds")
    opened: list[tuple[str, ...]] = []
    tar = rig.cache.tar
    rig.cache.tar = lambda *args, **kw: (opened.append(args[4:]), tar(*args, **kw))[1]
    (rig.repo / ".archive/rounds/r3/31").unlink()
    vc.fetch(rig.cache, ".archive/rounds")
    assert opened == [("r3/31",)] and len(here(rig)) == 300


def test_a_pack_is_checked_with_nothing_unpacked(rig: Rig, tmp_path: Path) -> None:
    write(tmp_path / "in", {"b/2": "two" * 500_000, "a": "", "b c/3": "three"})
    files = hash_tree(tmp_path / "in")
    (tmp_path / "work").mkdir()
    archive, _ = cache_pack.pack(tmp_path / "in", files, tmp_path / "work", rig.cache.tar)
    assert sorted(p.name for p in (tmp_path / "work").iterdir()) == sorted(["names", archive.name])
    assert not cache_pack.holds(archive, {**files, "a": (1, files["a"][1])}, rig.cache.tar)
    assert not cache_pack.holds(archive, {"b/2": files["b/2"]}, rig.cache.tar)


def test_a_path_tar_cannot_give_alone_comes_with_the_whole_pack(rig: Rig) -> None:
    """A hard link whose other name is outside the path."""
    tar = rig.cache.tar

    def no_part(*args: str, **kw: Any) -> None:
        if args[4:]:
            raise StoreError("tar failed: hard-link target")
        tar(*args, **kw)

    rig.cache.tar = no_part
    vc.fetch(rig.cache, ".archive/rounds/r2")
    assert here(rig) == [f"r2/{n}" for n in range(20, 30)]


def test_filing_says_what_room_a_pack_needs(rig: Rig, monkeypatch: pytest.MonkeyPatch) -> None:
    write(rig.repo / ".archive/more", {str(n): "x" * 100 for n in range(300)})
    monkeypatch.setattr(cache_file, "PACK_FREE_GIB", 5)
    object.__setattr__(rig.cache.spec, "keep_free_gib", 15)
    usage = shutil.disk_usage(rig.repo)
    monkeypatch.setattr(shutil, "disk_usage", lambda _: usage._replace(free=5 * 2**30))
    with pytest.raises(vc.CacheError, match="File its subfolders one at a time"):
        vc.file(rig.cache, ".archive/more")
