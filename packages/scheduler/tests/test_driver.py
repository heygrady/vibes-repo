"""Design goal: the batch script and the Slurm request do what the job file says on a host: paths
rewritten, the run bounded, setup once, failures recorded in DONE, a Containerfile built once."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

from vibes_scheduler.driver import driver, render_job_env, request, rewrite, sbatch_args


def test_rewrite_moves_the_job_folder_and_shares_the_rest() -> None:
    job = {
        "outputs_dir": "/workspace/job/out",
        "uploads": [{"dest": "/workspace/job/repo"}],
        "note": "HF_HOME=/workspace/hf UV_CACHE_DIR=/workspace/uv-cache; cd /workspace/job",
        "other": "/workspace/jobs-elsewhere /workspace.bak",
    }
    out = rewrite(job, "/r", "n")
    assert out["outputs_dir"] == "/r/runs/n/out"
    assert out["uploads"][0]["dest"] == "/r/runs/n/repo"
    assert out["note"] == "HF_HOME=/r/shared/hf UV_CACHE_DIR=/r/shared/uv-cache; cd /r/runs/n"
    assert out["other"] == "/r/shared/jobs-elsewhere /workspace.bak"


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


def test_sbatch_request_defaults_and_overrides(tmp_path: Path) -> None:
    req = request({"host": {"mem_gb": 48}}, tmp_path, "r")
    args = sbatch_args("n", "/r/runs/n", req, 2)
    assert "--gpus=1" in args and "--cpus-per-task=8" in args and "--mem=48G" in args
    assert "--time=135" in args and args[-1] == "/r/runs/n/driver.sh"
    cpu = sbatch_args("n", "/x", request({"host": {"gpus": 0}}, tmp_path, "r"), 1)
    assert not any(a.startswith("--gpus") for a in cpu)
    assert (
        request({"image": "img:2", "host": {"container": True}}, tmp_path, "r")["container"]
        == "img:2"
    )
    short = {"gpus": 1, "cpus": 16, "mem_gb": 40, "time_minutes": 18}
    bg = sbatch_args("n", "/r/runs/n", short, 0.25, nice=10000)
    assert "--time=18" in bg and "--nice=10000" in bg


def test_a_containerfile_builds_once_tagged_by_its_content(tmp_path: Path) -> None:
    (tmp_path / "box.Containerfile").write_text("FROM ubuntu:24.04\n")
    job = {"host": {"container": {"build": "box.Containerfile"}}}
    req = request(job, tmp_path, "myrepo")
    assert req["container"].startswith("localhost/myrepo-box:") and req["build"]
    (tmp_path / "box.Containerfile").write_text("FROM ubuntu:26.04\n")
    assert request(job, tmp_path, "myrepo")["container"] != req["container"]
    text = driver("/r/runs/n", "/r", [], 1, req["container"], build=True)
    assert f"podman image exists {req['container']} ||" in text


def test_job_env_quotes_values_and_skips_public_key() -> None:
    text = render_job_env(
        {"MAX": 32, "NOTE": "a b; $(rm -rf /) 'q'", "EMPTY": "", "PUBLIC_KEY": "k"}
    )
    assert "PUBLIC_KEY" not in text and text.splitlines()[0] == "export MAX=32"
    if shutil.which("bash"):
        out = subprocess.run(
            ["bash", "-c", f'{text}printf "%s|%s" "$NOTE" "$EMPTY"'],
            capture_output=True, text=True, check=True,
        ).stdout  # fmt: skip
        assert out == "a b; $(rm -rf /) 'q'|"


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


def test_every_job_is_submitted_without_requeue(tmp_path: Path) -> None:
    args = sbatch_args("n", "/r/runs/n", request({}, tmp_path, "r"), 1)
    assert "--no-requeue" in args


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


def test_the_card_is_logged_and_its_peak_printed(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("SLURM_RESTART_COUNT", raising=False)
    monkeypatch.setenv("CUDA_VISIBLE_DEVICES", "0")
    fake = tmp_path / "fakebin"
    fake.mkdir()
    smi = fake / "nvidia-smi"
    smi.write_text(
        '#!/bin/bash\necho "2026/12/10 12:00:00.000, 1200, 32607, 80.1, 5"\n'
        'echo "2026/12/10 12:00:05.000, 27100, 32607, 450.2, 99"\nexec sleep 30\n'
    )
    smi.chmod(0o755)
    monkeypatch.setenv("PATH", f"{fake}:{os.environ['PATH']}")
    _drive(tmp_path, "true\n", "sleep 1\n")
    assert "gpu peak 27100 MiB" in (tmp_path / "run.log").read_text()
    assert (tmp_path / "gpu.csv").read_text().count("\n") == 2
