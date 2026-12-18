"""WebDataset `.tar` shards + zstd Parquet index for image corpora, scans, and crops (ADR 0005).

Replaces tens of thousands of loose `.png`/`.jpg` files with 100-500 MB `.tar` shards plus an
`index.parquet` mapping `(key -> shard, member, sha256, size_bytes, ext, metadata_json)`.
"""

from __future__ import annotations

import hashlib
import io
import json
import tarfile
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

DEFAULT_SHARD_BYTES = 256 * 1024 * 1024  # 256 MiB
INDEX_FILE = "index.parquet"


@dataclass(frozen=True)
class ImageItem:
    """One image or crop to store in a WebDataset shard."""

    key: str
    ext: str  # e.g. ".jpg", ".png", ".webp"
    data: bytes
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ShardWriteResult:
    """Summary returned by :func:`write_image_shards`."""

    out_dir: Path
    index_path: Path
    shards: tuple[str, ...]
    item_count: int
    total_bytes: int


def write_image_shards(
    items: Iterable[ImageItem],
    out_dir: Path,
    *,
    max_shard_bytes: int = DEFAULT_SHARD_BYTES,
) -> ShardWriteResult:
    """Write `items` into `shard-NNNNN.tar` files plus a zstd `index.parquet`."""
    import pyarrow as pa
    import pyarrow.parquet as pq

    if max_shard_bytes <= 0:
        raise ValueError("max_shard_bytes must be positive")
    out_dir.mkdir(parents=True, exist_ok=True)
    rows: list[dict[str, Any]] = []
    shards: list[str] = []
    shard_idx = 0
    shard_bytes = 0
    total_bytes = 0
    tf: tarfile.TarFile | None = None
    shard_name = ""
    tmp_path: Path | None = None

    def _close_shard() -> None:
        nonlocal tf, tmp_path
        if tf is not None and tmp_path is not None:
            tf.close()
            tmp_path.replace(out_dir / shard_name)
            shards.append(shard_name)
            tf = None
            tmp_path = None

    def _open_shard() -> None:
        nonlocal tf, shard_name, tmp_path, shard_bytes, shard_idx
        shard_name = f"shard-{shard_idx:05d}.tar"
        tmp_path = out_dir / f".{shard_name}.tmp"
        tf = tarfile.open(tmp_path, mode="w")
        shard_bytes = 0
        shard_idx += 1

    try:
        for item in items:
            ext = item.ext if item.ext.startswith(".") else f".{item.ext}"
            member = f"{item.key}{ext}"
            if tf is None or (shard_bytes > 0 and shard_bytes + len(item.data) > max_shard_bytes):
                _close_shard()
                _open_shard()
            assert tf is not None
            info = tarfile.TarInfo(name=member)
            info.size = len(item.data)
            tf.addfile(info, io.BytesIO(item.data))
            digest = hashlib.sha256(item.data).hexdigest()
            rows.append(
                {
                    "key": item.key,
                    "shard": shard_name,
                    "member": member,
                    "sha256": digest,
                    "size_bytes": len(item.data),
                    "ext": ext,
                    "metadata_json": json.dumps(item.metadata, sort_keys=True),
                }
            )
            shard_bytes += len(item.data)
            total_bytes += len(item.data)
        _close_shard()
    except BaseException:
        if tf is not None:
            tf.close()
        if tmp_path is not None and tmp_path.exists():
            tmp_path.unlink()
        raise

    schema = pa.schema(
        [
            ("key", pa.string()),
            ("shard", pa.string()),
            ("member", pa.string()),
            ("sha256", pa.string()),
            ("size_bytes", pa.int64()),
            ("ext", pa.string()),
            ("metadata_json", pa.string()),
        ]
    )
    table = pa.Table.from_pylist(rows, schema=schema)
    index_path = out_dir / INDEX_FILE
    index_tmp = out_dir / f".{INDEX_FILE}.tmp"
    pq.write_table(table, index_tmp, compression="zstd")
    index_tmp.replace(index_path)
    return ShardWriteResult(
        out_dir=out_dir,
        index_path=index_path,
        shards=tuple(shards),
        item_count=len(rows),
        total_bytes=total_bytes,
    )


class ImageShardReader:
    """Read images directly from WebDataset `.tar` shards via `index.parquet` without unpacking."""

    def __init__(self, out_dir: Path) -> None:
        import pyarrow.parquet as pq

        self.out_dir = out_dir
        table = pq.read_table(out_dir / INDEX_FILE)
        self._index: dict[str, dict[str, Any]] = {row["key"]: row for row in table.to_pylist()}
        self._offsets: dict[str, dict[str, int]] = {}

    def keys(self) -> list[str]:
        return list(self._index)

    def info(self, key: str) -> dict[str, Any] | None:
        return self._index.get(key)

    def _member_offsets(self, shard: str) -> dict[str, int]:
        """Member -> data offset in one shard, from a single header walk, kept for the reader."""
        offsets = self._offsets.get(shard)
        if offsets is None:
            with tarfile.open(self.out_dir / shard, mode="r") as tf:
                offsets = {m.name: m.offset_data for m in tf if m.isfile()}
            self._offsets[shard] = offsets
        return offsets

    def get(self, key: str, *, verify: bool = False) -> bytes | None:
        """One image's bytes: a seek and a read once its shard's headers are walked."""
        row = self._index.get(key)
        if row is None:
            return None
        offset = self._member_offsets(row["shard"]).get(row["member"])
        if offset is None:
            return None
        with (self.out_dir / row["shard"]).open("rb") as f:
            f.seek(offset)
            data = f.read(row["size_bytes"])
        if verify and hashlib.sha256(data).hexdigest() != row["sha256"]:
            raise ValueError(f"sha256 mismatch for {key} in {row['shard']}")
        return data
