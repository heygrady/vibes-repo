"""Design goal: a queue job's spec is refused before anything is sent when it cannot run, its
paths land where the VM sees them (a `gdrive:` path under the host's Drive mount), the wrapper
is staged over the job's own run step, and the host count calls the repo's hook on the queue
and the product. The wrapper in a real bash is the shell selftest's (`selftest/shell_queue.py`)."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from vibes_scheduler import queue_host, queue_spec
from vibes_scheduler.host import stage_files
from vibes_scheduler.repo import Host

from .conftest import KeepingRemote

COLAB = Host("colab-l4", "", "/content/gpu-jobs", (), {"kind": "colab"})
BOX = Host("box", "u@box", "/srv/jobs", (), {})


def job(**queue: object) -> dict[str, object]:
    base = {"items": "gdrive:q/items.txt", "done": "gdrive:pages", "left": "m:left"}
    return {"name": "q-1", "max_hours": 23, "queue": {**base, **queue}}


@pytest.mark.parametrize(
    ("spec", "host", "wanted"),
    [
        (job(), COLAB, None),
        (job(), BOX, "need a Drive mount on box"),
        (job(left=""), COLAB, "queue needs left"),
        (job(chunk_hours=30), COLAB, "past the run's max_hours"),
        (job(color="red"), COLAB, "unknown field(s) color"),
        (job(items="/srv/q.txt", done="/srv/pages", mirror=["x"]), BOX, "must be a gdrive: path"),
        ({**job(), "serve": {"port": 1}}, COLAB, "server job cannot be a queue job"),
        ({"name": "plain"}, BOX, None),
    ],
)
def test_a_queue_spec_that_cannot_run_is_refused(spec, host, wanted) -> None:  # type: ignore[no-untyped-def]
    got = queue_spec.problem(spec, host)
    assert (got is None) if wanted is None else (wanted in (got or ""))


def test_drive_paths_land_under_the_mount_and_the_chunk_is_bounded_by_the_mode() -> None:
    q = queue_spec.QueueSpec.of(job(chunk_hours=21))
    assert q is not None
    env = queue_spec.env_for(q, COLAB, "football-scans", "q-1", "/content/gpu-jobs/runs/q-1", 1.0)
    assert env["QUEUE_ITEMS"] == "/content/drive/MyDrive/projects/football-scans/q/items.txt"
    assert env["QUEUE_DONE"] == "/content/drive/MyDrive/projects/football-scans/pages"
    assert env["QUEUE_MOUNT"] == "/content/drive/MyDrive"
    assert env["QUEUE_LEFT"] == "/content/gpu-jobs/runs/q-1/queue/left.txt"
    assert env["QUEUE_CHUNK_SECONDS"] == "3600"  # a 1-hour smoke, not the 21-hour chunk
    assert queue_spec.mac_volume(q.done, q, COLAB, "fs").root == "gdrive:projects/fs/pages"
    rooted = queue_spec.QueueSpec.of(job(drive="gdrive:"))
    assert rooted is not None
    assert queue_spec.mac_volume(rooted.done, rooted, COLAB, "fs").root == "gdrive:pages"


def run_env(tmp: Path, hook: str, **extra: str) -> dict[str, str]:
    return {
        **os.environ,
        "QUEUE_NAME": "q-1",
        "QUEUE_ITEMS": str(tmp / "items.txt"),
        "QUEUE_DONE": str(tmp / "done"),
        "QUEUE_LEFT_HOOK": hook,
        "QUEUE_PYTHON": sys.executable,
        "QUEUE_DIR": str(tmp / "run" / "queue"),
        "QUEUE_LEFT": str(tmp / "run" / "queue" / "left.txt"),
        **extra,
    }


def test_a_module_hook_is_called_with_the_queue_and_the_product(tmp_path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    (tmp_path / "items.txt").write_text("x\ny\n")
    (tmp_path / "done").mkdir()
    (tmp_path / "hooks").mkdir()
    (tmp_path / "hooks" / "qhook.py").write_text(
        "def left(items, done):\n"
        "    return [i for i in items.read_text().split() if not (done / i).exists()][:1]\n"
    )
    monkeypatch.syspath_prepend(str(tmp_path / "hooks"))
    env = run_env(tmp_path, "qhook:left")
    assert queue_host.count("before", env) == 0
    assert (tmp_path / "run" / "queue" / "left.txt").read_text() == "x\n"


def test_a_missing_mount_fails_the_count_with_the_phrase_the_mac_watches(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    env = run_env(tmp_path, "m:left", QUEUE_MOUNT=str(tmp_path / "nope"), QUEUE_MOUNT_WAIT_S="10")
    assert queue_host.count("before", env, sleep=lambda s: None) == 3
    out = capsys.readouterr().out
    assert queue_host.WAIT_PHRASE in out and "is not mounted" in out


def test_staging_puts_the_wrapper_over_the_jobs_run_step(world) -> None:  # type: ignore[no-untyped-def]
    q = {"items": "/srv/q.txt", "done": "/srv/pages", "left": "m:left", "chunk_hours": 0.1}
    remote = KeepingRemote()
    remote.reply("-exec perl")
    c = world.ctx(world.job(queue=q), remote=remote)
    stage_files(c, {"container": False, "build": None, "cpus": 1}, 0.2)
    sent = {cmd.split("/")[-1].strip("'"): data.decode() for cmd, data in remote.sent.items()}
    assert sent["run.sh"] == queue_spec.wrapper()
    assert "mkdir -p" in sent[queue_spec.JOB_RUN]  # the job's own run.sh, path-rewritten
    assert "export QUEUE_DONE=/srv/pages\n" in sent["job.env"]
    assert "export QUEUE_CHUNK_SECONDS=360\n" in sent["job.env"]
    assert queue_spec.HELPER in sent and "vibes_drive.py" in sent
