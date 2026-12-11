"""One ssh target and the run state of one job.

`Remote` builds the ssh command line (the only place ssh is spawned from) and `LocalShell` is its
stand-in for tests: the same commands run in a local `bash -c`, so no network, no ssh and no GPU
are needed. `Session` is a `Remote` plus the small JSON state file a rerun reads (what was pulled,
the Slurm job id), mode 600, under the repo's state folder.
"""

from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import processes
from .log import die

SSH_OPTIONS = (
    "-o", "BatchMode=yes",
    "-o", "ConnectTimeout=15",
    "-o", "LogLevel=ERROR",
    "-o", "ServerAliveInterval=20",
)  # fmt: skip


@dataclass(frozen=True)
class Remote:
    """A machine reached over ssh (a `user@host` or an ssh config alias)."""

    target: str
    options: tuple[str, ...] = SSH_OPTIONS

    def argv(self, command: str | None = None, *, forward_agent: bool = False) -> list[str]:
        """The command line. `forward_agent` adds `-A`: only the environment-build step asks."""
        head = ["ssh", *self.options, *(["-A"] if forward_agent else []), self.target]
        return head + ([command] if command is not None else [])

    def run(
        self, command: str, timeout: float = 60, *, forward_agent: bool = False
    ) -> tuple[int, str]:
        """(exit code, stdout). A timeout is code 124."""
        try:
            out = processes.runner.run(
                self.argv(command, forward_agent=forward_agent),
                capture_output=True,
                text=True,
                timeout=timeout,
                stdin=subprocess.DEVNULL,
            )
        except subprocess.TimeoutExpired:
            return 124, ""
        return out.returncode, out.stdout

    def send(self, command: str, data: bytes) -> None:
        """Run `command` on the machine with `data` on its stdin; raise when it fails."""
        processes.runner.run(self.argv(command), input=data, check=True)


class LocalShell(Remote):
    """Tests: commands run in a local shell instead of over ssh."""

    def __init__(self) -> None:
        super().__init__("local")

    def argv(self, command: str | None = None, *, forward_agent: bool = False) -> list[str]:
        return ["bash", "-c", command or "true"]


class Session:
    """A job's remote and its state file (`<state_dir>/<name>.json`)."""

    def __init__(self, state_dir: Path, name: str, remote: Remote) -> None:
        self.path = state_dir / f"{name}.json"
        self.remote = remote
        try:
            self.data: dict[str, Any] = json.loads(self.path.read_text())
        except (FileNotFoundError, ValueError):
            self.data = {}

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + f".{os.getpid()}.tmp")
        tmp.write_text(json.dumps(self.data, indent=2))
        os.chmod(tmp, 0o600)
        tmp.replace(self.path)  # atomic: a reader never sees a half-written record

    def __getitem__(self, k: str) -> Any:
        return self.data[k]

    def get(self, k: str, default: Any = None) -> Any:
        return self.data.get(k, default)

    def __setitem__(self, k: str, v: Any) -> None:
        self.data[k] = v
        self.save()

    def run(self, command: str, timeout: float = 60, check: bool = False) -> tuple[int, str]:
        rc, out = self.remote.run(command, timeout)
        if check and rc != 0:
            die(f"remote command failed ({rc}): {command[:120]}")
        return rc, out
