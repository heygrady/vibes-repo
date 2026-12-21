"""Design goal: a whole Drive job through the launcher on a real bash: it fetches its input from
the (mounted) Drive, files its result there with a receipt, and the Mac gets records, never
results; a run stopped at its time bound still files what it finished."""

from __future__ import annotations

import json
import os
import signal
import subprocess
import time

from vibes_scheduler import commands, drive_spec


def on_drive(world, run: str, **over: object):  # type: ignore[no-untyped-def]
    root = world.host_root.parent / "gdrive"
    (root / "projects/fixture/models/m1").mkdir(parents=True, exist_ok=True)
    (root / "projects/fixture/models/m1/w.txt").write_text("weights\n")
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["gdrive_mount"] = str(root)
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    (world.repo_root / "jobs/run.sh").write_text(run)
    d = {"reads": {"model": "models/m1"}, "writes": "scores", "run": "r1"}
    return world.ctx(world.job(drive=d, **over)), root / "projects/fixture/scores/parts/r1"


COPY = (
    "mkdir -p /workspace/job/out/p1 && cp $DRIVE_IN_MODEL/w.txt /workspace/job/out/p1/ "
    "&& echo 0 > /workspace/job/out/p1/DONE\n"
)


def test_the_job_files_its_own_results_and_the_mac_gets_only_records(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c, dest = on_drive(world, COPY)
    code = commands.run(c)
    out = capsys.readouterr().out
    assert code == 0, out + (world.host_root / "runs/t1/run.log").read_text()
    assert (dest / "p1/w.txt").read_text() == "weights\n" and (dest / "RECEIPT.json").exists()
    assert "1 part(s) complete on Drive" in out
    pulled = world.repo_root / ".local/work/gpu-host/t1"
    assert (pulled / "drive/RECEIPT.json").exists() and not (pulled / "p1").exists()
    assert commands.clean(c) == 0  # nothing on the host is the only copy


def test_a_job_that_files_nothing_fails(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c, dest = on_drive(world, "true\n")
    assert commands.run(c) != 0
    assert not (dest / "RECEIPT.json").exists()


def test_a_run_ended_at_its_bound_still_files_its_finished_part(world, tmp_path) -> None:  # type: ignore[no-untyped-def]
    c, dest = on_drive(world, COPY)
    commands.run(c)
    run = world.host_root / "runs/t1"
    (dest / "RECEIPT.json").unlink()
    (run / drive_spec.JOB_RUN).write_text(
        f"mkdir -p {run}/out/p2; echo y > {run}/out/p2/r; echo 0 > {run}/out/p2/DONE; sleep 60\n"
    )
    script = "set -a; . ./job.env; set +a; exec bash run.sh"
    proc = subprocess.Popen(["bash", "-c", script], cwd=run, start_new_session=True)
    until = time.time() + 20
    while not (run / "out/p2/DONE").exists() and time.time() < until:
        time.sleep(0.1)
    os.killpg(proc.pid, signal.SIGTERM)  # what `timeout` does to the run's group
    assert proc.wait(20) != 0
    assert (dest / "p2/DONE").exists() and not (dest / "RECEIPT.json").exists()
