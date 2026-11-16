"""What runs on the host for one job: path rewrite, the Slurm request, the driver script.

Job files are written for a pod: `/workspace/job` is the run folder and the rest of `/workspace`
is shared between jobs. On a host they become `<root>/runs/<name>` and `<root>/shared`
(`rewrite`), in the job, in `setup.sh` and `run.sh`, and in every uploaded `*.sh`.
"""

from __future__ import annotations

import re
import shlex
from pathlib import Path
from typing import Any

from .log import die
from .transfer import sha256_file

DEFAULT_REQUEST = {"gpus": 1, "cpus": 8, "mem_gb": 32, "container": False}


def rewrite(obj: Any, root: str, name: str) -> Any:
    """Pod paths to host paths: `/workspace/job` is this job's run folder, the rest of
    `/workspace` is shared between jobs (hf, uv-cache)."""
    if isinstance(obj, str):
        obj = re.sub(r"/workspace/job(?![\w.-])", f"{root}/runs/{name}", obj)
        return re.sub(r"/workspace(?![\w.-])", f"{root}/shared", obj)
    if isinstance(obj, list):
        return [rewrite(x, root, name) for x in obj]
    if isinstance(obj, dict):
        return {k: rewrite(v, root, name) for k, v in obj.items()}
    return obj


def localize_script(remote: str, root: str) -> str:
    """The perl one-liner that gives uploaded shell scripts the same rewrite as setup.sh."""
    return (
        rf"s{{/workspace/job(?![\w.-])}}{{{remote}}}g; "
        rf"s{{/workspace(?![\w.-])}}{{{root}/shared}}g"
    )


def render_job_env(env: dict[str, Any]) -> str:
    """`export K=V` lines for the driver to source; PUBLIC_KEY stays out (a pod-era field)."""
    return "".join(
        f"export {key}={shlex.quote(str(value))}\n"
        for key, value in env.items()
        if key != "PUBLIC_KEY"
    )


def request(job: dict[str, Any], repo_root: Path, image_prefix: str) -> dict[str, Any]:
    """The Slurm request and container image. `container` is false (host venv), true (the job's
    `image`), an image name, or `{"build": "<Containerfile>"}`: an image built once on the host
    and tagged by the file's content, so the installs run only when the file changes."""
    req = {**DEFAULT_REQUEST, **(job.get("host") or {}), "build": None}
    box = req["container"]
    if box is True:
        if not job.get("image"):
            die("host.container is true but the job names no `image`")
        req["container"] = job["image"]
    elif isinstance(box, dict):
        path = repo_root / box["build"]
        digest = sha256_file(path)[:12]
        req["container"] = f"localhost/{image_prefix}-{path.name.split('.')[0]}:{digest}"
        req["build"] = box["build"]
    return req


def driver(
    remote: str,
    root: str,
    path: list[str],
    max_hours: float,
    image: str | None,
    build: bool = False,
    assets_home: str | None = None,
) -> str:
    """The batch script: setup (once, `SETUP_OK`; every time in a container), then run bounded by
    `max_hours`, then `DONE` holding the exit code. `assets_home` mounts the replicas read-only
    in a container."""
    bound = f"timeout --kill-after=5m {int(max_hours * 3600)}s"
    ro = f"-v {assets_home}:{assets_home}:ro " if assets_home else ""
    if image:  # setup runs in every container (its installs die with it): keep it light
        inner = shlex.quote(
            "set -a; . ./job.env; set +a; "
            'bash setup.sh && echo "[driver] run $(date -u +%FT%TZ)" && bash run.sh'
        )
        make = (
            f"""podman image exists {image} || {{ echo "[driver] building {image} (once)"
  mkdir -p build-context && podman build -q -t {image} -f Containerfile build-context || rc=$?; }}
"""
            if build
            else ""
        )
        body = f"""rc=0
{make}if [ $rc = 0 ]; then
  echo "[driver] container {image} $(date -u +%FT%TZ) (bounded at {max_hours:g} h)"
  {bound} podman run --rm --cgroups=disabled --device nvidia.com/gpu=all --ipc=host \\
    -e CUDA_VISIBLE_DEVICES -v {root}:{root} {ro}-w {remote} {image} bash -c {inner}
  rc=$?
fi"""
    else:
        body = f"""export PATH={":".join(path)}:$PATH
rc=0
if [ ! -f SETUP_OK ]; then
  echo "[driver] setup $(date -u +%FT%TZ)"
  bash setup.sh && touch SETUP_OK || rc=$?
fi
if [ $rc = 0 ]; then
  echo "[driver] run $(date -u +%FT%TZ) (bounded at {max_hours:g} h)"
  {bound} bash run.sh
  rc=$?
fi"""
    return f"""#!/bin/bash
cd {remote}
exec >> run.log 2>&1
set -a; . ./job.env; set +a
echo "[driver] slurm job ${{SLURM_JOB_ID:-none}}: gpu ${{CUDA_VISIBLE_DEVICES:-none}}, $(nproc) cpu"
{body}
echo $rc > DONE.tmp; mv DONE.tmp DONE
exit $rc
"""


def sbatch_args(
    name: str, remote: str, req: dict[str, Any], max_hours: float, nice: int = 0
) -> list[str]:
    # past the driver's own bound, so DONE is always written
    minutes = int(req.get("time_minutes") or int(max_hours * 60) + 15)
    args = ["sbatch", "--parsable", f"--job-name={name}", f"--cpus-per-task={req['cpus']}"]
    if nice:
        args.append(f"--nice={nice}")
    if req["gpus"]:
        args.append(f"--gpus={req['gpus']}")
    args += [f"--mem={req['mem_gb']}G", f"--time={minutes}", f"--output={remote}/slurm.out"]
    return [*args, f"--chdir={remote}", f"{remote}/driver.sh"]
