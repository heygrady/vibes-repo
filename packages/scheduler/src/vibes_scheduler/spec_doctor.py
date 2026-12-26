"""`vibes-scheduler doctor JOB.json ...`: what is wrong with a job file, read without a host."""

from __future__ import annotations

import json
from pathlib import Path

from . import advice, matching, portability, serve, spec, speed, trust
from .log import say
from .repo import Repo
from .workspace import problems as uploads_problems


def doctor(repo: Repo, job_files: list[Path]) -> int:
    """Check each job's uploads (read raw) and its GPU rule (spec: no `expandable_segments`): a
    hand list that misses closure members of the packages its scripts sync is a failure (exit 1);
    an extra absent from the checkout is a warning. A folder means the job files in it."""
    bad = 0
    files = [f for p in job_files for f in (sorted(p.glob("*.json")) if p.is_dir() else [p])]
    for path in files:
        job = json.loads(path.read_text())
        found, warned = uploads_problems(repo.root, job, repo.workspace_data_file)
        texts = {
            str(job[key]): (repo.root / job[key]).read_text()
            for key in ("setup_script", "run_script")
            if job.get(key) and (repo.root / job[key]).is_file()
        }
        found = [*found, *spec.script_problems(job, texts)]
        found += [
            p
            for p in (
                spec.telemetry_problem(job),
                spec.plan_command_problem(job),
                spec.ladder_problem(job),
                serve.problem(job),
                matching.problem(job, repo.hosts()["hosts"]),
            )
            if p
        ]
        found += spec.modes_problems(job)
        warned = [*warned, *spec.disk_hygiene_warnings(job, texts)]
        warned += portability.warnings(repo.root, job, texts, repo.hosts()["hosts"])
        key = trust.key_for(repo.root, path, {})
        history = speed.longest_full_hours(trust.key_runs(repo.state, key))
        advised = advice.design_advice(job, texts, history)
        for line in found:
            say(f"FAIL {path.name}: {line}")
        for line in warned:
            say(f"warning {path.name}: {line}")
        for line in advised:
            say(f"advice {path.name}: {line}")
        if not found and not warned:
            say(f"ok {path.name}")
        bad += bool(found)
    return 1 if bad else 0
