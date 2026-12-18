"""Design goal: the driver's environment step on a real shell: two runs of one recipe share one
environment built once (the second skips setup), the run sees `ENV_DIR` and names it in its
job.env, a changed uploaded lock builds a new key, and a failed build leaves nothing behind."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from vibes_scheduler import envs
from vibes_scheduler.driver import driver


def _run(tmp_path: Path, name: str, setup: str, lock: str = "lock 1\n") -> Path:
    """One run of the recipe on the fake host: a stub `timeout`, and a no-op `flock` (macOS has
    none; the lock itself is util-linux's), the test's python as the host's `python3`."""
    stub = tmp_path / "bin"
    stub.mkdir(exist_ok=True)
    for tool, body in {"timeout": 'shift 2\nexec "$@"\n', "flock": "exit 0\n"}.items():
        (stub / tool).write_text(f"#!/bin/bash\n{body}")
        (stub / tool).chmod(0o755)
    path = [str(stub), str(Path(sys.executable).parent), "/usr/bin", "/bin"]
    run = tmp_path / "runs" / name
    (run / "code").mkdir(parents=True)
    (run / "code" / "uv.lock").write_text(lock)
    (run / "setup.sh").write_text(setup)
    (run / "run.sh").write_text('echo "$ENV_DIR" > seen\n')
    (run / "job.env").write_text("")
    for staged, body in envs.helper_files().items():
        (run / staged).write_bytes(body)
    plan = envs.Plan("paddle18", "d" * 64, str(tmp_path / "envs"))
    lines = envs.driver_lines(plan, str(run))
    text = driver(str(run), str(tmp_path), path, 0.01, None, env=lines)
    (run / "driver.sh").write_text(text)
    subprocess.run(["bash", str(run / "driver.sh")], check=False)
    return run


def test_one_recipe_is_built_once_and_shared(tmp_path: Path) -> None:
    setup = 'echo built >> "$ENV_DIR/../../builds"; mkdir -p "$ENV_DIR/venv"\n'
    first = _run(tmp_path, "a", setup)
    second = _run(tmp_path, "b", setup)
    assert (tmp_path / "builds").read_text() == "built\n"  # the second run skipped setup
    env_dir = Path((first / "seen").read_text().strip())
    assert env_dir == Path((second / "seen").read_text().strip())
    assert env_dir.parent == tmp_path / "envs" and (env_dir / "READY").is_file()
    assert f"export ENV_DIR={env_dir}" in (second / "job.env").read_text()
    assert (tmp_path / "envs" / f"{env_dir.name}.last_used").exists()
    assert "setup skipped" in (second / "run.log").read_text()
    third = _run(tmp_path, "c", setup, lock="lock 2\n")
    assert Path((third / "seen").read_text().strip()) != env_dir  # a new lock, a new key
    assert (tmp_path / "builds").read_text() == "built\nbuilt\n"


def test_a_failed_build_leaves_nothing(tmp_path: Path) -> None:
    run = _run(tmp_path, "a", 'mkdir -p "$ENV_DIR/venv"; exit 5\n')
    assert (run / "DONE").read_text().strip() == "5" and not (run / "seen").exists()
    assert not [p for p in (tmp_path / "envs").iterdir() if p.is_dir()]


def test_the_tiered_step_is_valid_bash(tmp_path: Path) -> None:
    plan = envs.Plan("p", "d", "/r/envs", tier="/drive/envs", wait_for="/drive", budget_gib=50)
    text = driver("/r/runs/n", "/r", [], 1, None, env=envs.driver_lines(plan, "/r/runs/n"))
    (tmp_path / "driver.sh").write_text(text)
    assert subprocess.run(["bash", "-n", str(tmp_path / "driver.sh")]).returncode == 0
    assert "--budget-gib 50" in text and "--wait-for /drive" in text
