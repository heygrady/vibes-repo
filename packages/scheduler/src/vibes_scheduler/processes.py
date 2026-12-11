"""The one place the launcher starts a local process (ssh streams, tar, rsync, sqlite3_rsync).

`runner` is module state: tests swap it for a fake in a fixture (monkeypatch, restored after)
that records each argv and answers with canned output, so the fast tests start no process.
"""

from __future__ import annotations

import subprocess
from typing import Any


class Runner:
    def run(self, argv: list[str], **kw: Any) -> subprocess.CompletedProcess[Any]:
        return subprocess.run(argv, **kw)

    def popen(self, argv: list[str], **kw: Any) -> subprocess.Popen[Any]:
        return subprocess.Popen(argv, **kw)


runner = Runner()
