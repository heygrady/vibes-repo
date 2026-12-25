"""The `tar` the packed form uses (docs/cache.md), apart so the tests pass their own."""

from __future__ import annotations

import os
import subprocess
from collections.abc import Callable

from vibes_store.errors import StoreError

Tar = Callable[..., None]


def run_tar(*args: str) -> None:
    """`tar --zstd <args>`; raises with the end of its stderr."""
    env = {**os.environ, "COPYFILE_DISABLE": "1"}  # no `._` files from macOS
    done = subprocess.run(["tar", "--zstd", *args], capture_output=True, check=False, env=env)
    if done.returncode != 0:
        raise StoreError(f"tar failed: {done.stderr.decode(errors='replace').strip()[-300:]}")
