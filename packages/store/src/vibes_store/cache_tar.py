"""The `tar` the packed form uses (docs/cache.md), apart so the tests pass their own."""

from __future__ import annotations

import os
import subprocess
import tempfile
from collections.abc import Callable
from typing import IO

from vibes_store.errors import StoreError

Tar = Callable[..., None]


def run_tar(*args: str, read: Callable[[IO[bytes]], None] | None = None) -> None:
    """`tar --zstd <args>`; raises with the end of its stderr. `read` gets its output, all of it."""
    env = {**os.environ, "COPYFILE_DISABLE": "1"}  # no `._` files from macOS
    argv = ["tar", "--zstd", *args]
    with tempfile.TemporaryFile() as err:
        with subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=err, env=env) as tar:
            assert tar.stdout is not None
            if read is not None:
                read(tar.stdout)
            while tar.stdout.read(2**20):
                pass
        if tar.returncode != 0:
            err.seek(0)
            raise StoreError(f"tar failed: {err.read().decode(errors='replace').strip()[-300:]}")
