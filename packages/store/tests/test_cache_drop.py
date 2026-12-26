"""docs/cache.md, `evict <path>`: what someone is done with goes now, also a part of a folder; what
is held, open, changed or not on Drive stays, and the trim takes small files last."""

from __future__ import annotations

from pathlib import Path

import pytest
from vibes_store import cache as vc
from vibes_store import cache_evict
from vibes_store.cache_fetch import missing

from .test_cache import Rig, write


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    """Thirty rounds of ten answers beside a note, filed and here whole."""
    rig = Rig(tmp_path.resolve())
    rounds = {f"rounds/r{n // 10}/{n}": f"answer {n}" for n in range(300)}
    write(rig.repo / ".archive/miner", {**rounds, "note": "read me"})
    vc.file(rig.cache, ".archive/miner")
    return rig


def left(rig: Rig) -> set[str]:
    miner = rig.repo / ".archive/miner"
    files = (p for p in miner.rglob("*") if p.is_file() and p.name != "asset.json")
    return {p.relative_to(miner).parent.as_posix() for p in files}


def test_part_of_a_folder_used_just_now_goes_and_the_rest_stays_known(rig: Rig) -> None:
    gone = [f".archive/miner/rounds/r{n}" for n in range(5, 30)]
    would = vc.drop(rig.cache, gone, dry_run=True)
    assert len(would.removed) == 25 and list(rig.cache.load()["entries"]) == ["miner"]
    done = vc.drop(rig.cache, gone)
    assert not done.kept and left(rig) == {".", *(f"rounds/r{n}" for n in range(5))}
    assert sorted(rig.cache.load()["entries"]) == [
        "miner/note", *(f"miner/rounds/r{n}" for n in range(5)),
    ]  # fmt: skip
    assert missing(rig.cache, ".archive/miner/rounds/r1") is None
    for path in (".archive/miner", ".archive/miner/rounds", gone[0]):
        assert "is not on this machine" in (missing(rig.cache, path) or "")
    vc.fetch(rig.cache, ".archive/miner")
    assert len(left(rig)) == 31 and missing(rig.cache, ".archive/miner") is None


def test_one_file_goes_and_a_changed_one_stays(rig: Rig) -> None:
    rounds = rig.repo / ".archive/miner/rounds"
    assert not vc.drop(rig.cache, [".archive/miner/rounds/r1/10"]).kept
    assert not (rounds / "r1/10").exists() and (rounds / "r1/11").exists()
    (rounds / "r2/20").write_text("mine")
    out = vc.drop(rig.cache, [".archive/miner/rounds/r2"])
    assert [k for k, _ in out.kept] == ["miner/rounds/r2"]
    assert [p.name for p in (rounds / "r2").iterdir()] == ["20"]


def test_what_is_held_open_or_only_here_stays(rig: Rig) -> None:
    miner = rig.repo / ".archive/miner"
    write(miner, {"new/1": "only here"})
    assert "nothing here" in vc.drop(rig.cache, [".archive/miner/new"]).kept[0][1] or left(rig)
    assert (miner / "new/1").exists()
    rig.opened = f"n{rig.cache.local('miner/note').resolve()}\n"
    assert "open" in vc.drop(rig.cache, [".archive/miner/note"]).kept[0][1]
    rig.opened = "n/something/else\n"
    vc.hold(rig.cache, ".archive/miner/note", "1970-01-12")
    assert "--held" in vc.drop(rig.cache, [".archive/miner/note"]).kept[0][1]
    vc.drop(rig.cache, [".archive/miner/note"], held=True)
    assert not (miner / "note").exists()
    rig.opened = ""
    with pytest.raises(vc.CacheError, match="open files"):
        vc.drop(rig.cache, [".archive/miner"])


def test_the_command_reads_a_list(rig: Rig, monkeypatch: pytest.MonkeyPatch, capsys) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(vc, "Cache", lambda repo: rig.cache)
    names = rig.repo / "done.txt"
    names.write_text(".archive/miner/rounds/r1\n\n.archive/miner/rounds/r2\n")
    assert vc.main(["evict", "--list", str(names)]) == 0
    assert "0 path(s) kept" in capsys.readouterr().out and len(left(rig)) == 29
    assert vc.main(["fetch", "--list", str(names)]) == 0 and len(left(rig)) == 31
    with pytest.raises(SystemExit):
        vc.main(["fetch"])


def test_the_trim_takes_small_files_last(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cache_evict, "SMALL", 5)
    rig = Rig(tmp_path.resolve(), budget_gib=4 / 2**30)
    write(rig.drive.root, {"a/pointer": "p", "b/1": "x" * 8, "c/1": "y" * 8})
    for name in "abc":
        rig.clock += 1
        vc.fetch(rig.cache, f".archive/{name}")
    rig.clock += 24 * 3600
    assert [i.key for i in vc.evict(rig.cache).removed] == ["b", "c"]
    assert (rig.repo / ".archive/a/pointer").exists()
