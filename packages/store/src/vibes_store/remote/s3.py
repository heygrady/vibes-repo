"""`Blobs` on an S3-compatible bucket (Cloudflare R2), through pyarrow's S3 filesystem, the client
a workbench repo's market-store already uses. Needs the `s3` extra (`vibes-store[s3]`).
Credentials come from the environment or a filesystem the caller built; nothing here prints or
stores them."""

from __future__ import annotations

import builtins
import importlib
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from vibes_store.errors import StoreError
from vibes_store.remote.blobs import check_key

CHUNK = 8 << 20  # the read size when streaming a file through the client


class S3Blobs:
    def __init__(self, fs: Any, bucket: str, base: str = "") -> None:
        """`fs` is a `pyarrow.fs.FileSystem` pointed at the bucket's endpoint; `base` is a key
        prefix inside the bucket that every key lives under."""
        self.fs, self.bucket, self.base = fs, bucket, base.strip("/")
        self._types = importlib.import_module("pyarrow.fs")

    @classmethod
    def from_env(cls, env: Mapping[str, str], bucket_var: str = "R2_DATA_BUCKET") -> S3Blobs:
        """From the environment market-store reads: CLOUDFLARE_ACCOUNT_ID, R2_ACCESS_KEY_ID,
        R2_SECRET_ACCESS_KEY and the bucket's name in `bucket_var`."""
        need = ["CLOUDFLARE_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", bucket_var]
        missing = [k for k in need if not env.get(k)]
        if missing:
            raise StoreError(f"missing from the environment: {missing}")  # names only
        pafs = importlib.import_module("pyarrow.fs")
        fs = pafs.S3FileSystem(
            access_key=env["R2_ACCESS_KEY_ID"],
            secret_key=env["R2_SECRET_ACCESS_KEY"],
            endpoint_override=f"https://{env['CLOUDFLARE_ACCOUNT_ID']}.r2.cloudflarestorage.com",
            region="auto",
        )
        return cls(fs, env[bucket_var])

    def _name(self, key: str) -> str:
        return "/".join(p for p in (self.bucket, self.base, check_key(key)) if p)

    def put(self, key: str, source: Path) -> None:
        with source.open("rb") as src, self.fs.open_output_stream(self._name(key)) as out:
            while block := src.read(CHUNK):
                out.write(block)

    def get(self, key: str, target: Path) -> None:
        name = self._name(key)
        if self.fs.get_file_info(name).type == self._types.FileType.NotFound:
            raise KeyError(key)
        with self.fs.open_input_stream(name) as src, target.open("wb") as out:
            while block := src.read(CHUNK):
                out.write(block)

    def exists(self, key: str) -> bool:
        return self.fs.get_file_info(self._name(key)).type == self._types.FileType.File

    def list(self, prefix: str) -> builtins.list[str]:
        root = "/".join(p for p in (self.bucket, self.base) if p) + "/"
        select = self._types.FileSelector(root.rstrip("/"), allow_not_found=True, recursive=True)
        keys = (i.path[len(root) :] for i in self.fs.get_file_info(select) if i.is_file)
        return sorted(k for k in keys if k.startswith(prefix))
