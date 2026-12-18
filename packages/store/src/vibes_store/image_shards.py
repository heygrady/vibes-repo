"""WebDataset `.tar` shards + zstd Parquet index for image corpora, scans, and crops (ADR 0005).

Replaces tens of thousands of loose `.png`/`.jpg` files with 100-500 MB `.tar` shards plus an
`index.parquet` mapping `(key -> shard, member, sha256, size_bytes, ext, metadata_json)`.
`ImageShardCache` keeps a growing, rebuildable cache as appendable segments of such sets.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import shutil
import tarfile
import threading
import time
from collections.abc import Callable, Iterable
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


SEGMENTS_DIR = "segments"


class ImageShardCache:
    """A rebuildable image cache that grows run by run without loose files (ADR 0005).

    `root/segments/<segment>/` each hold one `write_image_shards` set (`.tar` shards and an
    `index.parquet`). A run looks keys up across every segment (`get`), buffers what it makes
    (`add`), and writes the buffer as a new segment (`flush`, also when the buffer passes a
    shard's worth of bytes). `compact` rewrites every segment into one, dropping the keys `keep`
    rejects (crops orphaned by a key change, entries past a budget), then removes the old
    segments. A segment appears only when whole: it is written under a temporary name and renamed.
    One process writes a cache at a time; within it, `get`, `add` and `flush` are thread-safe.
    """

    def __init__(self, root: Path, *, max_shard_bytes: int = DEFAULT_SHARD_BYTES) -> None:
        self.root = root
        self.max_shard_bytes = max_shard_bytes
        self._lock = threading.Lock()
        self._buffer: dict[str, ImageItem] = {}
        self._buffer_bytes = 0
        self._readers: list[ImageShardReader] = [ImageShardReader(p) for p in self._scan()]
        self._seq = 0

    def _scan(self) -> list[Path]:
        seg_root = self.root / SEGMENTS_DIR
        if not seg_root.is_dir():
            return []
        return sorted(
            p for p in seg_root.iterdir()
            if p.is_dir() and not p.name.startswith(".") and (p / INDEX_FILE).exists()
        )  # fmt: skip

    def segments(self) -> list[Path]:
        """Whole segments, oldest first (names sort by write time)."""
        with self._lock:
            return [r.out_dir for r in self._readers]

    def get(self, key: str, *, verify: bool = False) -> bytes | None:
        """The newest bytes stored for `key`: the unflushed buffer first, then newest segment."""
        with self._lock:
            item = self._buffer.get(key)
            readers = list(self._readers)
        if item is not None:
            return item.data
        for reader in reversed(readers):
            data = reader.get(key, verify=verify)
            if data is not None:
                return data
        return None

    def __contains__(self, key: str) -> bool:
        with self._lock:
            if key in self._buffer:
                return True
            readers = list(self._readers)
        return any(r.info(key) is not None for r in readers)

    def add(self, item: ImageItem) -> Path | None:
        """Buffer one image; returns the new segment when the buffer was flushed."""
        with self._lock:
            old = self._buffer.get(item.key)
            self._buffer_bytes += len(item.data) - (len(old.data) if old else 0)
            self._buffer[item.key] = item
            full = self._buffer_bytes >= self.max_shard_bytes
        return self.flush() if full else None

    def _write_segment(self, items: list[ImageItem]) -> ImageShardReader:
        self._seq += 1
        stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime())
        name = f"{stamp}-{os.getpid()}-{self._seq:04d}"
        seg_root = self.root / SEGMENTS_DIR
        tmp = seg_root / f".{name}.tmp"
        write_image_shards(items, tmp, max_shard_bytes=self.max_shard_bytes)
        final = seg_root / name
        tmp.replace(final)
        return ImageShardReader(final)

    def flush(self) -> Path | None:
        """Write the buffer as a new segment; None when the buffer is empty. The buffer keeps
        answering until the segment is whole, so a key is never briefly missing."""
        with self._lock:
            items = list(self._buffer.values())
        if not items:
            return None
        reader = self._write_segment(items)
        with self._lock:
            self._readers.append(reader)
            for item in items:
                if self._buffer.get(item.key) is item:
                    del self._buffer[item.key]
                    self._buffer_bytes -= len(item.data)
        return reader.out_dir

    def compact(self, keep: Callable[[str], bool] | None = None) -> Path | None:
        """Rewrite every segment into one, newest copy of each key wins, dropping keys `keep`
        rejects; the old segments are removed after the new one is whole. None when empty."""
        self.flush()
        with self._lock:
            old = list(self._readers)
        if not old:
            return None
        seen: set[str] = set()
        items: list[ImageItem] = []
        for reader in reversed(old):
            for key in reader.keys():
                if key in seen or (keep is not None and not keep(key)):
                    continue
                seen.add(key)
                row = reader.info(key) or {}
                data = reader.get(key)
                if data is None:
                    continue
                meta = json.loads(row.get("metadata_json") or "{}")
                items.append(ImageItem(key=key, ext=row.get("ext", ""), data=data, metadata=meta))
        new = self._write_segment(items) if items else None
        with self._lock:
            self._readers = [new] if new else []
        for reader in old:
            shutil.rmtree(reader.out_dir)
        return new.out_dir if new else None
