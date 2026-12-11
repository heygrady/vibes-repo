"""The shell selftest (`yarn check:scheduler-shell`), not a test tier: a fake host on disk, its
root under tmp, stub `sbatch`, `squeue`, `timeout`, `df`, `nvidia-smi` on its PATH, and a
repo (scheduler.json, hosts.json, assets.json) beside it.

`LocalShell` runs the launcher's ssh commands in a local bash, and the stub `sbatch` runs the
batch script at once, so a whole job (upload, submit, follow, pull) runs with no network, no ssh,
no Slurm and no GPU.
"""

from __future__ import annotations

import json
import stat
import subprocess
from dataclasses import dataclass
from pathlib import Path

import pytest
from vibes_scheduler import Ctx, LocalShell, Remote, Repo, trust

STUBS = {
    # runs the batch script at once; the job id is 42 (the last argument is the script)
    "sbatch": 'for a in "$@"; do s="$a"; done\nbash "$s" >/dev/null 2>&1\necho 42\n',
    "squeue": "exit 0\n",
    "scancel": "exit 0\n",
    "timeout": 'shift 2\nexec "$@"\n',  # GNU timeout is not on a stock Mac
    "df": 'echo "100G"\n',
    "nproc": "echo 1\n",
    "nvidia-smi": 'echo "Fake GPU, 0 MiB, 1000 MiB"\n',
}


class CheckedShell(LocalShell):
    """`LocalShell` that parses each command with `bash -n` before running it: the syntax pass
    over every remote command the scenarios send."""

    def argv(self, command: str | None = None, *, forward_agent: bool = False) -> list[str]:
        text = command or "true"
        done = subprocess.run(["bash", "-n", "-c", text], capture_output=True, text=True)
        assert done.returncode == 0, f"bash -n: {done.stderr}\n{text}"
        return super().argv(command)


@dataclass
class World:
    repo_root: Path
    host_root: Path
    bin: Path

    def repo(self) -> Repo:
        return Repo.load(self.repo_root)

    def job(self, name: str = "t1", **over: object) -> Path:
        body = {
            "name": name,
            "max_hours": 0.2,
            "checkpoint": "short: fixture job",
            "uploads": [{"paths": ["code"], "dest": "/workspace/job/code"}],
            "setup_script": "jobs/setup.sh",
            "run_script": "jobs/run.sh",
            "outputs_dir": "/workspace/job/out",
            "download_to": ".local/work/gpu-host/" + name,
            "host": {"gpus": 0, "cpus": 1, "mem_gb": 1},
            **over,
        }
        path = self.repo_root / "jobs" / f"{name}.json"
        path.write_text(json.dumps(body))
        return path

    def ctx(
        self, job: Path, host: str | None = None, remote: Remote | None = None,
        mode: str = "full", proven: bool = True,
    ) -> Ctx:  # fmt: skip
        """`proven` (default) records a green smoke and burn-in for the spec's trust key, so a
        full run passes the ladder's gate; the ladder's own scenarios pass False."""
        c = Ctx(self.repo(), job, host, remote=remote or CheckedShell(), mode=mode)
        if proven:
            prove(c.repo.state, c.trust_key)
        return c


def prove(state: Path, key: str) -> None:
    """A green smoke and burn-in for `key` in the trust file (the gate then allows a full run)."""
    with trust.editing(state) as data:
        runs = data["keys"].setdefault(key, {"spec": "fixture", "runs": []})["runs"]
        if not runs:
            for mode in ("smoke", "burnin"):
                runs.append({"run": f"fixture-{mode}", "slurm_job": "0", "mode": mode,
                             "exit": 0, "verdict": "green"})  # fmt: skip


@pytest.fixture
def world(tmp_path: Path) -> World:
    repo_root, host_root, bin_dir = tmp_path / "repo", tmp_path / "host", tmp_path / "bin"
    for d in (repo_root / "jobs", repo_root / "code", host_root, bin_dir):
        d.mkdir(parents=True)
    for name, body in STUBS.items():
        f = bin_dir / name
        f.write_text("#!/bin/bash\n" + body)
        f.chmod(f.stat().st_mode | stat.S_IEXEC)
    (repo_root / "code" / "main.py").write_text("print('hi')\n")
    (repo_root / "jobs" / "setup.sh").write_text("echo setup > $HOME_MARK 2>/dev/null; true\n")
    (repo_root / "jobs" / "run.sh").write_text(
        "mkdir -p /workspace/job/out/part-1 && echo result > /workspace/job/out/part-1/r.txt "
        "&& echo 0 > /workspace/job/out/part-1/DONE\n"
    )
    hosts = {
        "default": "box",
        "hosts": {"box": {"ssh": "user@box", "root": str(host_root), "path": [str(bin_dir)]}},
    }
    (repo_root / "hosts.json").write_text(json.dumps(hosts))
    (repo_root / "scheduler.json").write_text(
        json.dumps(
            {
                "hosts": "hosts.json",
                "assets": "assets.json",
                "state": ".local/state",
                "name": "fixture",
                "pullRecord": {"workRoot": ".local/work/gpu-host"},
            }
        )
    )
    (repo_root / "assets.json").write_text(
        json.dumps(
            {
                "home": str(host_root / "assets"),
                "manifests": "manifests",
                "exclude": [],
                "assets": {},
            }
        )
    )
    return World(repo_root, host_root, bin_dir)
