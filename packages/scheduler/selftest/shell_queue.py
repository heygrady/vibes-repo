"""Design goal: on a real bash, the queue wrapper counts what is left from the product alone,
runs the job's own step on that list, counts again, and runs nothing once the product holds
every item; a hook command that fails is said, not raised."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from vibes_scheduler import queue_host, queue_spec


def stage(run: Path, job_run: str) -> None:
    """The run folder as the launcher stages it: the helper, the wrapper as run.sh, the job's
    own step as queue-run.sh."""
    run.mkdir(parents=True)
    for name, body in queue_spec.helper_files().items():
        (run / name).write_bytes(body)
    (run / "run.sh").write_text(queue_spec.wrapper())
    (run / queue_spec.JOB_RUN).write_text(job_run)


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


# The repo's hook as a command: items with no receipt file in the product.
LEFT_CMD = 'while read -r i; do [ -f "$QUEUE_DONE/$i" ] || echo "$i"; done < "$QUEUE_ITEMS"'
# The job's own step: one receipt per listed item, and a log of what it was given.
JOB_RUN = 'while read -r i; do touch "$QUEUE_DONE/$i"; echo "$i" >> ran.log; done < "$QUEUE_LEFT"\n'


def test_the_wrapper_counts_from_the_product_runs_the_rest_then_runs_nothing(tmp_path) -> None:  # type: ignore[no-untyped-def]
    (tmp_path / "items.txt").write_text("a\nb\n\nc\n")
    (tmp_path / "done").mkdir()
    (tmp_path / "done" / "a").touch()  # a receipt from an earlier chunk (another VM)
    run = tmp_path / "run"
    stage(run, JOB_RUN)
    env = run_env(tmp_path, LEFT_CMD)
    got = subprocess.run(["bash", "run.sh"], cwd=run, env=env, capture_output=True, text=True)
    assert got.returncode == 0, got.stdout + got.stderr
    assert (run / "ran.log").read_text() == "b\nc\n"  # only what the product lacked
    state = json.loads((run / "queue" / "state.json").read_text())
    assert (state["items"], state["before"], state["after"]) == (3, 2, 0)
    again = subprocess.run(["bash", "run.sh"], cwd=run, env=env, capture_output=True, text=True)
    assert again.returncode == 0 and "q-1 is done: nothing left of 3" in again.stdout
    assert (run / "ran.log").read_text() == "b\nc\n"  # the job's step did not run
    assert (run / "queue" / "EMPTY").exists()


def test_a_failing_hook_is_said_not_raised(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    (tmp_path / "items.txt").write_text("a\n")
    assert queue_host.count("before", run_env(tmp_path, "exit 7")) == 3
    assert "left hook failed" in capsys.readouterr().out
