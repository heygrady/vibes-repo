"""Design goal: the batch script and the Slurm request do what the job file says on a host: paths
rewritten, the run bounded, setup once, failures recorded in DONE, a Containerfile built once."""

from __future__ import annotations

import subprocess
from pathlib import Path

from vibes_scheduler.driver import driver


def test_driver_is_valid_bash_and_bounds_the_run(tmp_path: Path) -> None:
    for image in (None, "docker.io/library/ubuntu:24.04"):
        text = driver("/r/runs/n", "/r", ["/a/bin", "/usr/lib/wsl/lib"], 1.5, image)
        assert "timeout --kill-after=5m 5400s" in text
        script = tmp_path / "driver.sh"
        script.write_text(text)
        assert subprocess.run(["bash", "-n", str(script)]).returncode == 0
    assert "export PATH=/a/bin:$PATH" in driver("/x", "/r", ["/a/bin"], 1, None)
    boxed = driver("/r/runs/n", "/r", [], 1, "img:1", assets_home="/r/assets")
    assert "--device nvidia.com/gpu=all" in boxed and "-v /r:/r -v /r/assets:/r/assets:ro " in boxed


def _drive(tmp_path: Path, setup: str, run: str) -> None:
    (tmp_path / "setup.sh").write_text(setup)
    (tmp_path / "run.sh").write_text(run)
    (tmp_path / "job.env").write_text("export LABEL=smoke\n")
    stub = tmp_path / "bin"
    stub.mkdir()
    (stub / "timeout").write_text('#!/bin/bash\nshift 2\nexec "$@"\n')
    (stub / "timeout").chmod(0o755)
    text = driver(str(tmp_path), str(tmp_path), [str(stub), "/usr/bin", "/bin"], 0.01, None)
    (tmp_path / "driver.sh").write_text(text)
    subprocess.run(["bash", str(tmp_path / "driver.sh")], check=False)


def test_failed_setup_is_recorded_and_skips_the_run(tmp_path: Path) -> None:
    _drive(tmp_path, "exit 7\n", "touch RAN\n")
    assert (tmp_path / "DONE").read_text().strip() == "7"
    assert not (tmp_path / "RAN").exists() and not (tmp_path / "SETUP_OK").exists()


def test_run_follows_setup_sees_the_job_env_and_records_its_code(tmp_path: Path) -> None:
    _drive(tmp_path, "true\n", 'echo "label=$LABEL" > seen; exit 3\n')
    assert (tmp_path / "SETUP_OK").exists()
    assert (tmp_path / "seen").read_text() == "label=smoke\n"
    assert (tmp_path / "DONE").read_text().strip() == "3"


def test_setup_reruns_when_an_uploaded_lock_changes_and_only_then(tmp_path: Path) -> None:
    """A --rerun keeps the run folder; a venv built from an older lock must not be reused."""
    (tmp_path / "repo").mkdir()
    (tmp_path / "repo" / "uv.lock").write_text("lock 1\n")
    (tmp_path / "setup.sh").write_text("echo x >> setups\n")
    (tmp_path / "run.sh").write_text("true\n")
    (tmp_path / "job.env").write_text("")
    stub = tmp_path / "bin"
    stub.mkdir()
    (stub / "timeout").write_text('#!/bin/bash\nshift 2\nexec "$@"\n')
    (stub / "timeout").chmod(0o755)
    path = [str(stub), "/usr/bin", "/bin", "/sbin"]
    (tmp_path / "driver.sh").write_text(driver(str(tmp_path), str(tmp_path), path, 0.01, None))

    def drive() -> int:
        subprocess.run(["bash", str(tmp_path / "driver.sh")], check=False)
        return len((tmp_path / "setups").read_text().splitlines())

    assert drive() == 1 and len((tmp_path / "SETUP_OK").read_text().strip()) == 16
    assert drive() == 1  # same dependencies: setup is kept
    (tmp_path / "repo" / "uv.lock").write_text("lock 2\n")
    assert drive() == 2  # a new lock: setup runs again


def test_a_requeued_job_refuses_to_run_again(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("SLURM_RESTART_COUNT", "1")
    _drive(tmp_path, "true\n", "touch RAN\n")
    assert (tmp_path / "DONE").read_text().strip() == "3"
    assert not (tmp_path / "RAN").exists()
    assert "not running again" in (tmp_path / "run.log").read_text()


def test_the_run_gets_the_hard_open_file_limit(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("SLURM_RESTART_COUNT", raising=False)
    _drive(tmp_path, "true\n", "ulimit -n > soft; ulimit -Hn > hard\n")
    assert (tmp_path / "soft").read_text() == (tmp_path / "hard").read_text()
