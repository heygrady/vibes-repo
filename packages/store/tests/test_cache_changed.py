"""docs/cache.md: a changed local file is never overwritten, and it stops only a fetch that asks
for it; a folder's own asset.json is never a change."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest
from vibes_store import cache as vc
from vibes_store.cache_fetch import missing

from .test_cache import Rig, write


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    return Rig(tmp_path.resolve(), budget_gib=0)


def packed_with_a_changed_round(rig: Rig) -> Path:
    """A folder of many rounds, packed on Drive; here only one round, changed since."""
    rounds = rig.repo / ".archive/rounds"
    write(rounds, {f"r{n // 10}/{n}": f"answer {n}" for n in range(300)})
    vc.file(rig.cache, ".archive/rounds")
    assert (rig.drive.root / "rounds/_pack.json").exists()
    shutil.rmtree(rounds)
    write(rounds, {"r1/10": "my answer"})
    with rig.cache.state() as state:
        state["entries"].clear()
        rig.cache.save(state)
    return rounds


def test_a_change_elsewhere_in_the_pack_stays_and_does_not_stop_a_fetch(rig: Rig) -> None:
    rounds = packed_with_a_changed_round(rig)
    said: list[str] = []
    rig.cache.say = said.append
    vc.fetch(rig.cache, ".archive/rounds/r2")
    assert (rounds / "r2/25").read_text() == "answer 25"
    assert (rounds / "r1/10").read_text() == "my answer"
    assert any("1 local file(s) differ from Drive and stay" in line for line in said)
    with pytest.raises(vc.CacheError, match="differ from Drive"):
        vc.fetch(rig.cache, ".archive/rounds/r1")
    rig.clock += 24 * 3600
    vc.evict(rig.cache)  # what Drive has goes, the change does not
    assert [p.name for p in rounds.rglob("*") if p.is_file() and p.name != "asset.json"] == ["10"]
    assert (rounds / "r1/10").read_text() == "my answer"


def test_a_folder_filed_inside_another_keeps_its_own_asset_json(rig: Rig) -> None:
    folder = rig.repo / ".archive/rounds/r1"
    write(folder, {"1": "one", "asset.json": '{"owner": "me", "note": "ours"}'})
    vc.file(rig.cache, ".archive/rounds/r1")
    write(rig.drive.root, {"rounds/r2/1": "two"})
    vc.fetch(rig.cache, ".archive/rounds")  # Drive's r1/asset.json has the date and counts too
    assert (folder / "asset.json").read_text() == '{"owner": "me", "note": "ours"}'
    assert (rig.repo / ".archive/rounds/r2/1").read_text() == "two"
    assert missing(rig.cache, ".archive/rounds") is None
    assert not vc.status(rig.cache).changed
    rig.clock += 24 * 3600
    vc.evict(rig.cache)
    assert not (rig.repo / ".archive/rounds").exists()
