"""`vibes-scheduler new parts|result NAME`: a job that starts portable instead of as a copy.

It writes one spec and one short script. The spec says what the job needs (its tier, tiers.py),
never where it runs;
its inputs and results are on Drive (`drive`), its environment is a shared recipe, and the script
uses `$JOB_LIB`. The recipe is named, not invented: the repo's own ones are listed, and only a new
name gets a setup script of its own.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from . import drive_spec, envs
from .log import die, say
from .repo import Repo

SHAPES = ("parts", "result")
NAME = re.compile(r"[a-z0-9][a-z0-9-]*")

PARTS = """#!/bin/bash
# {name}: <what it makes, in one line>. One finished part per input file, filed on Drive as it
# ends; a rerun skips the parts already there. Nothing here names a host or a Drive path.
set -euo pipefail
. "$JOB_LIB"

left=${{LIMIT:-0}} # a smoke does this many; 0 is all of them
for input in "$DRIVE_IN_INPUT"/*; do
  part=$(basename "$input")
  if part_done "$part"; then continue; fi
  dir=$(part_open "$part")
  wc -c < "$input" > "$dir/bytes.txt" # the work goes here: read $input, write into $dir
  part_close "$part"
  left=$((left - 1))
  if [ "$left" = 0 ]; then break; fi
done
"""

RESULT = """#!/bin/bash
# {name}: <what it makes, in one line>. One result, filed on Drive whole when it is finished.
# Nothing here names a host or a Drive path.
set -euo pipefail
. "$JOB_LIB"

if part_done result; then exit 0; fi
dir=$(part_open result)
find "$DRIVE_IN_INPUT/" -type f | wc -l > "$dir/files.txt" # the work goes here: write into $dir
part_close result
"""

SETUP = """#!/bin/bash
# The {recipe} environment, built once per host into $ENV_DIR and shared by every job naming it.
set -euo pipefail
uv venv --python 3.13 "$ENV_DIR/venv"
# uv pip install --python "$ENV_DIR/venv/bin/python" <package>==<version>
"""


def jobs_dir(repo: Repo) -> Path:
    return repo.hosts_file.parent / "jobs"


def recipes(folder: Path) -> dict[str, dict[str, Any]]:
    """Every recipe the repo's job files name: its setup script and `environment` entry."""
    found: dict[str, dict[str, Any]] = {}
    for path in sorted(folder.glob("*.json")):
        try:
            job = json.loads(path.read_text())
        except ValueError:
            continue
        name = envs.recipe(job) if isinstance(job, dict) else None
        if name and job.get("setup_script"):
            env = {k: v for k, v in job["environment"].items() if k in ("inputs", "packages")}
            found.setdefault(name, {"setup": job["setup_script"], "env": env})
    return found


def spec_for(
    shape: str, name: str, a: dict[str, str], download_to: str, tier: str = "cpu"
) -> dict[str, Any]:
    drive = {"reads": {"input": a["reads"]}, "writes": a["writes"], "run": "${RUN:-1}"}
    if shape == "result":
        drive = {**drive, "writes": f"{a['writes'].rstrip('/')}/${{RUN:-1}}", "as": "version"}
        smoke: dict[str, Any] = {"max_hours": 0.5}
    else:
        smoke = {"max_hours": 0.5, "env": {"LIMIT": "2"}}
    return {
        "name": f"{name}-${{RUN:-1}}",
        "max_hours": 2,
        "checkpoint": "short: one result"
        if shape == "result"
        else "parts filed on Drive as they end; a rerun skips them",
        "self_resumes": shape == "parts",
        "environment": {"recipe": a["recipe"]},
        "setup_script": a["setup"],
        "run_script": a["run"],
        "uploads": [],
        "drive": drive,
        "outputs_dir": "/workspace/job/out",
        "download_to": f"{download_to}/{name}-${{RUN:-1}}",
        "host": {"tier": tier, "cpus": 2, "mem_gb": 4, "container": False},
        "plan": {
            "memory_gib": 2,
            "memory_driver": "a guess: put the peak the smoke run shows here",
            "disk_gib": 5,
        },
        "modes": {"smoke": smoke},
    }


def new(
    repo: Repo, shape: str, name: str, recipe: str | None, reads: str, writes: str,
    folder: Path | None = None, tier: str = "cpu",
) -> int:  # fmt: skip
    if not NAME.fullmatch(name):
        die(f"{name!r}: a job's name is lower-case letters, digits and -")
    folder = (folder or jobs_dir(repo)).absolute()
    if not folder.is_relative_to(repo.root.absolute()):
        die(f"{folder} is outside the repo {repo.root}")
    known = recipes(folder)
    if not recipe:
        have = ", ".join(sorted(known)) or "none yet"
        die(f"name the environment with --recipe (this repo has: {have}); a new name starts one")
    stem = name.replace("-", "_")
    spec_file, script = folder / f"{name}.json", folder / f"{stem}_run.sh"
    setup = folder / f"{recipe.replace('-', '_')}_setup.sh"

    def rel(path: Path) -> str:
        return path.relative_to(repo.root.absolute()).as_posix()

    held = known.get(recipe, {"setup": rel(setup), "env": {}})
    job = spec_for(
        shape, name,
        {"recipe": recipe, "setup": held["setup"], "run": rel(script), "reads": reads,
         "writes": writes},
        repo.pull_record.work_root if repo.pull_record else ".local/work/jobs", tier,
    )  # fmt: skip
    job["environment"] |= held["env"]
    files = {
        spec_file: json.dumps(job, indent=2) + "\n",
        script: (PARTS if shape == "parts" else RESULT).format(name=name),
    }
    if recipe not in known:
        files[setup] = SETUP.format(recipe=recipe)
    taken = [rel(p) for p in files if p.exists()]
    if taken:
        die(f"{', '.join(taken)} already there: nothing written")
    bad = drive_spec.section_problem({**job, "name": name, "drive": _plain(job["drive"])})
    bad = bad or envs.problem({"environment": {"recipe": recipe}}, repo.root)
    if bad:
        die(bad)
    folder.mkdir(parents=True, exist_ok=True)
    for path, text in files.items():
        path.write_text(text)
        if path.suffix == ".sh":
            path.chmod(0o755)
        say(f"wrote {rel(path)}")
    say(
        "next: write the work in the script, name the code it needs in `uploads`, then "
        f"`where {rel(spec_file)}` and `run {rel(spec_file)} --mode smoke`"
    )
    return 0


def _plain(drive: dict[str, Any]) -> dict[str, Any]:
    return json.loads(json.dumps(drive).replace("${RUN:-1}", "1"))
