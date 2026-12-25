"""After a job, or beside it: judge its telemetry and bring home what the Mac takes from it.

`pull_all` is the end of every followed run; `pull` the same for a run nobody followed. Each
pull is verified (pull.py) and safe to repeat.
"""

from __future__ import annotations

import time

from . import drive_spec, retention, trust
from .host import Ctx
from .log import say
from .pull import (
    mark_run_pulled,
    pull_dir,
    pull_pages,
    pull_top_files,
    sync_outputs,
    unpulled_pages,
)
from .watch import DRIVER_FOLDERS, PLAN, PLAN_FILE, judge, plan_skipped

PULL_ATTEMPTS = 30
RETRY_S = 60


def failed_line(name: str, code: int) -> str:
    return f"FAILED: {name} exited with code {code} (its outputs may be partial; see run.log)"


def host_exit(c: Ctx) -> int | None:
    """The exit code the host wrote to DONE (None: not finished)."""
    rc, done = c.sh(f"cat {c.remote}/DONE 2>/dev/null", 30)
    first = done.split()[0] if rc == 0 and done.split() else ""
    return None if not first else int(first) if first.isdigit() else 1


def pull_finished(c: Ctx) -> None:
    """Pull finished pages (`page_marker` jobs) until none are left; the record comes first."""
    c.record()
    while pull_pages(c.sess, c.job, c.local_root):
        pass


def judge_run(c: Ctx) -> str | None:
    """Judge the run's telemetry with job-doctor on the host, before the pull carries the report
    home (watch.judge; a burn-in keeps its envelope); prints the verdict and returns it (None:
    unjudged), never changing the exit code."""
    return judge(c.sh, c.job, c.remote, c.conf.host_core, envelope=c.mode == "burnin")


def results_pulled(c: Ctx) -> bool:
    """A pulled folder of the job's own (not the driver's telemetry or plan), or a plan that said
    there was nothing to run."""
    names = [*c.sess.get("synced", []), *c.sess.get("pulled_pages", [])]
    return any(n not in DRIVER_FOLDERS for n in names) or plan_skipped(
        c.local_root / PLAN / PLAN_FILE
    )


def pull_all(c: Ctx, code: int) -> int:
    verdict = judge_run(c)
    for attempt in range(1, PULL_ATTEMPTS + 1):
        try:
            if c.job.get("drive"):  # its results are on Drive already
                c.record()
                code = drive_spec.finish(c.sess, c.job, c.remote, c.local_root, code, c.repo)
                break
            pull_finished(c)
            failed = sync_outputs(c.sess, c.job, c.local_root, final=True)
            pull_top_files(c.sess, c.job, c.local_root)  # DONE, job.json: no folder holds them
            if failed:
                code = code or 1
                say(f"{failed} output(s) could not be verified; rerun pull to retry")
            break
        except Exception as e:
            say(f"output sync failed (attempt {attempt}): {type(e).__name__}: {e}; retrying")
        time.sleep(RETRY_S)
    else:
        say(
            f"outputs could not be pulled in {PULL_ATTEMPTS} attempts; they stay on the host; rerun"
        )
        return code or 1
    missing = [] if c.job.get("drive") else unpulled_pages(c.sess, c.job, c.local_root)
    if missing:
        say(f"{len(missing)} finished page folder(s) on the host were never pulled into "
            f"{c.local_root}: {', '.join(missing[:5])}; rerun `pull` to retry")  # fmt: skip
        code = code or 1
    burnin = c.mode == "burnin"  # a time-boxed burn-in's result is its telemetry
    queue = bool(c.job.get("queue") or c.job.get("drive"))
    if code == 0 and c.job.get("outputs_dir") and not (burnin or queue) and not results_pulled(c):
        say(f"the job succeeded but no {c.job['outputs_dir']}/*/ folder held a done marker")
        code = 1
    if not code:
        mark_run_pulled(c.sess, c.remote)  # the run-level proof `clean --older-than` reads
    c.sh(f"mkdir -p {c.remote}/logs && cp {c.remote}/run.log {c.remote}/slurm.out {c.remote}/logs/")
    (c.local_root / "_logs" / ".verified").unlink(missing_ok=True)  # logs grow: always re-pull
    pull_dir(c.sess, c.remote + "/logs", c.local_root / "_logs")
    trust.finished(c, code, verdict)
    if not c.conf.is_colab:
        retention.clean_after_job(c.repo, c.host, c.sess.remote)
    return code


def pull(c: Ctx) -> int:
    """Pull a job's finished pages (`page_marker`), its folders and its declared `outputs`, no
    submit. Once the host's DONE exists every folder and declared output is pulled, each
    sha-verified; a failed job and a declared output that is missing are said out loud."""
    before = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    code = host_exit(c)
    if c.job.get("drive"):
        if code is not None:
            return pull_all(c, code)
        say(f"{c.name} is still running; it files its own results on Drive")
        return 0
    verdict = judge_run(c)
    pull_finished(c)
    failed = sync_outputs(c.sess, c.job, c.local_root, final=code is not None)
    pull_top_files(c.sess, c.job, c.local_root)
    missing = unpulled_pages(c.sess, c.job, c.local_root)
    if missing:
        say(f"{len(missing)} finished page folder(s) on the host were never pulled: "
            f"{', '.join(missing[:5])}")  # fmt: skip
        failed += len(missing)
    after = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    say(f"{after - before} new pages or folders pulled to {c.local_root}")
    if code is not None and not failed:
        trust.finished(c, code, verdict)
    if code:
        say(failed_line(c.name, code))
    if failed:
        say(f"{failed} output(s) could not be pulled; rerun `pull` to retry")
    return 1 if (code or failed) else 0
