"""Design goal: image corpora pack into WebDataset `.tar` shards + zstd `index.parquet` and read
back directly by key with optional sha256 verification without unpacking loose files."""

from __future__ import annotations

from pathlib import Path

from vibes_store.image_shards import ImageItem, ImageShardReader, write_image_shards


def test_write_and_read_image_shards_across_rollover(tmp_path: Path) -> None:
    items = [
        ImageItem("p001", ".jpg", b"a" * 60, {"season": 1990}),
        ImageItem("p002", "png", b"b" * 60, {"season": 1991}),
        ImageItem("p003", ".webp", b"c" * 60, {"season": 1992}),
    ]
    res = write_image_shards(items, tmp_path, max_shard_bytes=100)
    assert res.item_count == 3
    assert res.total_bytes == 180
    assert res.shards == ("shard-00000.tar", "shard-00001.tar", "shard-00002.tar")
    assert res.index_path.is_file()

    reader = ImageShardReader(tmp_path)
    assert reader.keys() == ["p001", "p002", "p003"]
    assert reader.get("p001", verify=True) == b"a" * 60
    assert reader.get("p002", verify=True) == b"b" * 60
    assert reader.get("p003", verify=True) == b"c" * 60
    assert reader.get("missing") is None
    info = reader.info("p002")
    assert info is not None and info["ext"] == ".png" and info["size_bytes"] == 60


def test_reads_walk_each_shard_once_then_seek(tmp_path: Path, monkeypatch) -> None:
    import tarfile

    items = [ImageItem(f"p{i:03d}", ".jpg", bytes([i]) * 40, {}) for i in range(50)]
    write_image_shards(items, tmp_path)
    reader = ImageShardReader(tmp_path)
    opens: list[str] = []
    real_open = tarfile.open
    monkeypatch.setattr(
        tarfile, "open", lambda *a, **k: opens.append(str(a[0])) or real_open(*a, **k)
    )
    for i in range(50):
        assert reader.get(f"p{i:03d}", verify=True) == bytes([i]) * 40
    assert len(opens) == 1  # one header walk for the shard, then plain seeks
