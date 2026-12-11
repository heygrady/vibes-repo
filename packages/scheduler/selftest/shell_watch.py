"""Design goal: on a fake host with a stub `host-core`, a whole job runs sampled by default, its
telemetry and job-doctor report come home with the outputs, `status` judges a running job's
telemetry, a plan that prints the sentinel ends the job ok without `run.sh`, and a host with no
host-core runs the job unsampled."""

from __future__ import annotations

import json

from vibes_scheduler import LocalShell, commands
from vibes_scheduler.watch import PLAN_SENTINEL

# `sample --out DIR -- CMD...` runs CMD and writes a row; `job-doctor` prints a green verdict
HOST_CORE = """#!/bin/bash
case "$1" in
  sample) out="$3"; shift 4; mkdir -p "$out"
    HOST_CORE_PROGRESS="$out/progress.json" "$@"; rc=$?
    echo "{\\"exit_code\\": $rc}" >> "$out/telemetry.jsonl"; exit $rc ;;
  job-doctor) echo "status: green (samples=1, fake)"; exit 0 ;;
esac
exit 2
"""


def with_host_core(world) -> str:  # type: ignore[no-untyped-def]
    stub = world.bin / "host-core"
    stub.write_text(HOST_CORE)
    stub.chmod(0o755)
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["host_core"] = str(stub)
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    return str(stub)


def test_a_job_is_sampled_and_its_report_comes_home(world, capsys) -> None:  # type: ignore[no-untyped-def]
    with_host_core(world)
    (world.repo_root / "jobs" / "run.sh").write_text(
        "mkdir -p /workspace/job/out/part-1 && echo $HOST_CORE_PROGRESS > "
        "/workspace/job/out/part-1/progress-path && echo 0 > /workspace/job/out/part-1/DONE\n"
    )
    c = world.ctx(world.job())
    assert commands.run(c) == 0
    local = c.local_root
    assert (local / "telemetry" / "telemetry.jsonl").read_text() == '{"exit_code": 0}\n'
    assert "status: green" in (local / "telemetry" / "job-doctor.txt").read_text()
    seen = (local / "part-1" / "progress-path").read_text().strip()
    assert seen == f"{c.remote}/out/telemetry/progress.json"
    out = capsys.readouterr().out
    assert "job-doctor: status: green (samples=1, fake)" in out


def test_status_judges_a_running_job_and_says_when_there_is_no_telemetry(world) -> None:  # type: ignore[no-untyped-def]
    with_host_core(world)
    runs = world.host_root / "runs"
    for name, telemetry in (("live", True), ("bare", False)):
        run = runs / name
        (run / "out" / "telemetry").mkdir(parents=True)
        (run / "SLURM_JOB").write_text("7\n")
        (run / "TELEMETRY").write_text(f"{run}/out/telemetry\n")
        if telemetry:
            (run / "out" / "telemetry" / "telemetry.jsonl").write_text("{}\n")
    text = commands.status(world.repo(), remote=LocalShell())
    assert "live: slurm 7; job-doctor: status: green (samples=1, fake)" in text
    assert "bare: slurm 7; no telemetry" in text


def test_a_plan_that_finds_nothing_to_run_ends_the_job_ok(world, capsys) -> None:  # type: ignore[no-untyped-def]
    with_host_core(world)
    (world.repo_root / "jobs" / "run.sh").write_text("touch /workspace/job/RAN\n")
    plan = f"echo 'reuse: every step'; echo '{PLAN_SENTINEL}'"
    c = world.ctx(world.job(plan_command=plan))
    assert commands.run(c) == 0
    assert not (world.host_root / "runs" / "t1" / "RAN").exists()
    assert PLAN_SENTINEL in (c.local_root / "plan" / "plan.txt").read_text()
    assert "nothing to run" in (world.host_root / "runs" / "t1" / "run.log").read_text()


def test_a_failed_plan_fails_the_job_and_skips_the_run(world) -> None:  # type: ignore[no-untyped-def]
    (world.repo_root / "jobs" / "run.sh").write_text("touch /workspace/job/RAN\n")
    c = world.ctx(world.job(plan_command="echo partial; exit 4"))
    assert commands.run(c) == 4
    assert not (world.host_root / "runs" / "t1" / "RAN").exists()


def test_a_host_without_host_core_runs_the_job_unsampled(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job())
    assert commands.run(c) == 0
    assert not (c.local_root / "telemetry").exists()
    log = (world.host_root / "runs" / "t1" / "run.log").read_text()
    assert "telemetry off: the host entry names no host_core; running unsampled" in log
    assert "names no host_core" in capsys.readouterr().out
