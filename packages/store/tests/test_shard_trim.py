"""Design goal (docs/image-shards.md): a shard cache holds a size limit by dropping whole segments,
least recently used first, and never one the running process needs, even if a trim is killed."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from vibes_store import shard_trim
from vibes_store.image_shards import ImageItem, ImageShardCache, trim_caches
from vibes_store.shard_trim import plan_trim, record_budget

SIZE = 50_000


def filled(root: Path, names: str, start: int = 1000) -> ImageShardCache:
    """A cache with one segment per name, written in that order, opened afresh (nothing in use)."""
    cache = ImageShardCache(root)
    for i, name in enumerate(names):
        cache.add(ImageItem(name, ".png", name.encode() * SIZE))
        seg = cache.flush()
        assert seg is not None
        for p in (*seg.iterdir(), seg):
            os.utime(p, (start + i, start + i))
    return ImageShardCache(root)


def held(cache: ImageShardCache, names: str) -> str:
    return "".join(n for n in names if ImageShardCache(cache.root).get(n) is not None)


def test_trim_drops_the_least_recently_used_segments_and_a_dry_run_drops_none(
    tmp_path: Path,
) -> None:
    filled(tmp_path, "abcd").get("a")  # an earlier run read the oldest segment
    cache = ImageShardCache(tmp_path)
    one = plan_trim([tmp_path], 0).before // 4
    dry = cache.trim(2 * one + 100, dry_run=True)
    assert len(cache.segments()) == 4 and dry.after <= dry.limit < dry.before
    plan = cache.trim(2 * one + 100)
    assert [s.path for s in plan.drop] == [s.path for s in dry.drop]
    assert cache.get("b") is None and "c" not in cache  # this process sees the drop at once
    assert held(cache, "abcd") == "ad"


def test_segments_this_run_wrote_read_or_asked_about_stay_over_the_limit(tmp_path: Path) -> None:
    cache = filled(tmp_path, "abc")
    assert cache.get("a") and "b" in cache
    cache.add(ImageItem("new", ".png", b"n" * SIZE))
    cache.flush()
    plan = cache.trim(0)
    assert len(plan.drop) == 1 and plan.after > plan.limit
    assert cache.get("a") and cache.get("b") and cache.get("new") and cache.get("c") is None


def test_two_caches_share_one_limit(tmp_path: Path) -> None:
    crops = filled(tmp_path / "crops", "ac", start=1000)
    pages = filled(tmp_path / "pages", "bd", start=1000)
    os.utime(pages.segments()[0], (1000.5, 1000.5))
    total = plan_trim([crops.root, pages.root], 0).before
    plan = trim_caches([crops, pages], total // 2 + 100)
    assert plan.after <= plan.limit
    assert held(crops, "ac") + held(pages, "bd") == "cd"


def test_a_killed_trim_loses_nothing_else_and_the_next_one_finishes_it(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cache = filled(tmp_path, "abc")
    limit = plan_trim([tmp_path], 0).before // 3 + 100

    def killed(*_a: object, **_k: object) -> None:
        raise KeyboardInterrupt

    with monkeypatch.context() as m:
        m.setattr(shard_trim.shutil, "rmtree", killed)
        with pytest.raises(KeyboardInterrupt):
            cache.trim(limit)
    stale = tmp_path / "segments" / ".20260101T000000-1-0001.tmp"
    stale.mkdir()
    os.utime(stale, (1000, 1000))
    (tmp_path / "segments" / ".now.tmp").mkdir()  # another write in progress
    assert held(cache, "abc") == "bc"
    ImageShardCache(tmp_path).trim(limit)
    assert held(cache, "abc") == "c"
    hidden = [p.name for p in (tmp_path / "segments").iterdir() if p.name.startswith(".")]
    assert hidden == [".now.tmp"]


def test_a_segment_another_process_trimmed_reads_as_a_miss(tmp_path: Path) -> None:
    mine = filled(tmp_path, "ab")
    ImageShardCache(tmp_path).trim(0)
    assert mine.get("a") is None and mine.get("b") is None
    assert plan_trim([tmp_path], 0).before == 0


def test_the_limit_comes_from_the_nearest_record(tmp_path: Path) -> None:
    folder = tmp_path / "v1" / "crops"
    folder.mkdir(parents=True)
    record = tmp_path / "asset.json"
    record.write_text('{"designation": "cache", "budget_gib": 40}')
    assert record_budget(folder) == 40 * 2**30
    record.write_text('{"designation": "cache", "budget": "5 GiB"}')
    assert record_budget(folder) == 5 * 2**30
    record.write_text('{"designation": "cache", "budget": "lots"}')
    with pytest.raises(ValueError, match="not a size"):
        record_budget(folder)
    record.write_text('{"designation": "cache"}')
    assert record_budget(folder) is None
