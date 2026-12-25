"""Design goal: the batch script and the Slurm request do what the job file says on a host: paths
rewritten, the run bounded, setup once, failures recorded in DONE, a Containerfile built once."""

from __future__ import annotations

import shlex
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
    # what the shell assigns, read by a POSIX shell lexer: each line is one `export K=V`
    assigned = dict(shlex.split(line)[1].split("=", 1) for line in text.splitlines())
    assert assigned == {"MAX": "32", "NOTE": "a b; $(rm -rf /) 'q'", "EMPTY": ""}


def test_every_job_is_submitted_without_requeue(tmp_path: Path) -> None:
    args = sbatch_args("n", "/r/runs/n", request({}, tmp_path, "r"), 1)
    assert "--no-requeue" in args


def test_a_container_job_removes_its_container_and_dead_ones_slurm_left() -> None:
    """Slurm kills conmon with the job, so podman never cleans up: the driver names the container
    for its job, removes it after the run and on TERM, and first removes running-looking
    containers whose conmon is gone (2026-12-18, six dead "Up" records on the 5090)."""
    text = driver("/r/runs/n", "/r", [], 1, "img:1")
    sweep = text.index("{{.State.ConmonPid}}")
    trap = text.index("trap 'podman rm -f -t 0 --ignore \"$cname\" >/dev/null 2>&1; exit 143' TERM")
    run = text.index('podman run --rm --name "$cname" --cgroups=disabled')
    after = text.index('podman rm -f -t 0 --ignore "$cname" >/dev/null 2>&1\ntrap - TERM')
    done = text.index("echo $rc > DONE.tmp")
    assert 'cname="job-${SLURM_JOB_ID:-$$}"' in text
    assert 'kill -0 "$cp" 2>/dev/null && continue' in text
    assert sweep < trap < run < after < done
    assert "podman" not in driver("/r/runs/n", "/r", [], 1, None)


def test_the_script_skips_the_run_after_a_failed_setup_and_ends_with_the_runs_code() -> None:
    text = driver("/r/runs/n", "/r", ["/a/bin"], 1.5, None)
    order = ["export PATH=/a/bin:$PATH", ". ./job.env", "bash setup.sh && echo", "|| rc=$?",
             'if [ $rc = 0 ] && [ -z "$skip" ]; then', "timeout --kill-after=5m 5400s bash run.sh",
             "echo $rc > DONE.tmp; mv DONE.tmp DONE", "exit $rc"]  # fmt: skip
    at = [text.index(x) for x in order]
    assert at == sorted(at)
    assert '"$(cat SETUP_OK 2>/dev/null)" != "$setup_key"' in text  # rebuilt when a lock changes
    assert "SLURM_RESTART_COUNT" in text and "ulimit" in text


def test_a_container_reads_the_replicas_read_only() -> None:
    text = driver("/r/runs/n", "/r", [], 1, "img:1", assets_home="/r/assets")
    assert "--device nvidia.com/gpu=all" in text
    assert "-v /r:/r -v /r/assets:/r/assets:ro " in text


def test_a_colab_gpu_job_finds_nvml_before_setup_and_others_are_untouched() -> None:
    from vibes_scheduler.environment import build_script

    plain = driver("/r/runs/n", "/r", [], 1, None)
    assert "nvidia.conf" not in plain + build_script("/r/runs/n", [])
    for env in (None, "env-step"):  # a cached environment skips setup, not the fix
        text = driver("/r/runs/n", "/r", [], 1, None, env=env, colab_gpu=True)
        assert text.index("zz-colab-nvidia.conf") < text.index(env or "bash setup.sh")
        assert "&& ldconfig || true\nfi" in text
    built = build_script("/r/runs/n", [], True)
    assert built.index("zz-colab-nvidia.conf") < built.index("bash setup.sh")
