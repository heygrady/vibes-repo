"""What runs on the host for one job: path rewrite, the Slurm request, the driver script.

Job files are written for a pod: `/workspace/job` is the run folder and the rest of `/workspace`
is shared between jobs. On a host they become `<root>/runs/<name>` and `<root>/shared`
(`rewrite`), in the job, in `setup.sh` and `run.sh`, and in every uploaded `*.sh`.
"""

from __future__ import annotations

import re
import shlex
import textwrap
from pathlib import Path
from typing import Any

from . import system, tiers
from .log import die
from .portable import CPUS
from .watch import Watch, plan_lines, sampler_lines, timebox_lines

DEFAULT_REQUEST = {"gpus": 1, "cpus": 8, "mem_gb": 32, "container": False}

# What a finished setup was built from: setup.sh and every dependency file the job uploaded
# (lock files and manifests, outside in/, out/, work/ and installed trees). `SETUP_OK` holds
# it; setup runs again when it changes, so an uploaded lock with new dependencies is installed
# (2026-11-29: a --rerun kept a venv built before duckdb and a workspace member were added, and
# every run died on ModuleNotFoundError).
SETUP_KEY = (
    "setup_key=$( { cat setup.sh; find . \\( -path ./in -o -path ./out -o -path ./work "
    "-o -path ./scratch -o -name .venv -o -name node_modules -o -name .git \\) -prune -o -type f "
    "\\( -name uv.lock -o -name pyproject.toml -o -name package.json -o -name yarn.lock "
    "-o -name 'requirements*.txt' \\) -print | LC_ALL=C sort | xargs cat; } "
    "| { sha256sum 2>/dev/null || shasum -a 256; } | cut -c1-16 ); "
    "[ ${#setup_key} = 16 ] || { echo '[driver] cannot hash the setup inputs'; "
    "false; }"
)


# The GPU host is an RTX 5090 under WSL (GPU-PV), where a job can take the whole card down
# (primer: zelda-characters `.devnotes/primers/5090-wsl-cuda-jobs.md`, 2026-12-10). The driver
# gives every job two of its rules; the third (no `expandable_segments`) is checked at submit
# (`spec.script_problems`). The host's own fix is HAGS off (owner, on the box).
# - A job Slurm requeued after a node failure does not run again: Dec 8 a job that crashed the
#   host ran again after each reboot, five times. `--no-requeue` (sbatch_args) is the first
#   guard; this is the second, for a host that still requeues.
# - The open-file limit is raised to the hard limit: CUDA under WSL holds descriptors and jobs
#   inherited 1,024 (run 4: out of file descriptors at 886).
GPU_GUARDS = """if [ "${SLURM_RESTART_COUNT:-0}" -gt 0 ]; then
  echo "[driver] requeued after a node failure (restart ${SLURM_RESTART_COUNT}): not running again"
  echo 3 > DONE.tmp; mv DONE.tmp DONE
  exit 3
fi
ulimit -n "$(ulimit -Hn)" 2>/dev/null || true"""

# A container job leaves a dead podman record behind unless the driver removes it (2026-12-18:
# six "Up" llama-cpp containers, 5 h to 2 days old, none running). With --cgroups=disabled the
# container and its conmon live in the Slurm job's cgroup, and Slurm kills that whole cgroup when
# the job ends (cancel, time limit, even a normal end), so conmon's cleanup (state update, --rm)
# never runs. So the driver names the container for its job and removes it itself: on TERM
# (Slurm's KillWait gives the trap 30 s) and after the run; and first sweeps containers podman
# says are running whose conmon is gone, the ones a SIGKILL left before any trap could run.
CONTAINER_HYGIENE = """cname="job-${SLURM_JOB_ID:-$$}"
for c in $(podman ps --filter status=running --format '{{.Names}}' 2>/dev/null); do
  cp=$(podman inspect -f '{{.State.ConmonPid}}' "$c" 2>/dev/null)
  [ -n "$cp" ] && [ "$cp" != 0 ] && kill -0 "$cp" 2>/dev/null && continue
  echo "[driver] removing dead container $c (its conmon is gone)"
  podman rm -f -t 0 --ignore "$c" >/dev/null 2>&1
done
podman rm -f -t 0 --ignore "$cname" >/dev/null 2>&1
trap 'podman rm -f -t 0 --ignore "$cname" >/dev/null 2>&1; exit 143' TERM"""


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


def request(
    job: dict[str, Any], repo_root: Path, image_prefix: str, boxes: bool = False
) -> dict[str, Any]:
    """The Slurm request and container image. `container` is false (host venv), true (the job's
    `image`), an image name, or `{"build": "<Containerfile>"}`: an image built once on the host
    and tagged by the file's content, so the installs run only when the file changes. On a host
    that runs containers (BOXES), `system` is the same with a Containerfile made from the list.
    `build` is the Containerfile's content, None when nothing is built."""
    want = job.get("host") or {}
    req = {**DEFAULT_REQUEST, **tiers.with_gpus(want), "build": None}
    if want.get("gpu") == "none":  # `gpu: none` alone asks Slurm for no card (matching.problem)
        req["gpus"] = 0
    box = req["container"]
    if box is True:
        if not job.get("image"):
            die("host.container is true but the job names no `image`")
        req["container"] = job["image"]
    elif isinstance(box, dict):
        path = repo_root / box["build"]
        req["build"] = path.read_bytes()
        req["container"] = system.image(image_prefix, path.name.split(".")[0], req["build"])
    elif boxes and (names := system.packages(job)):
        req["build"] = system.containerfile(names)
        req["container"] = system.image(image_prefix, "system", req["build"])
    return req


# What a container gets from the host's environment store (envs.driver_lines exports them).
ENV_VARS = (
    "ENV_DIR", "ENV_PLATFORM", "UV_PROJECT_ENVIRONMENT", "UV_PYTHON_INSTALL_DIR", "UV_CACHE_DIR",
    "UV_NO_SYNC",
)  # fmt: skip


def container_mounts(root: str, assets_home: str | None, envs_dir: str | None) -> str:
    """The run's bind mounts: the host root at the same path (the run folder, the shared folder,
    the uv cache and the envs store under it), the asset replicas read-only, and the envs store
    on its own only when it lies outside the root."""
    ro = f"-v {assets_home}:{assets_home}:ro " if assets_home else ""
    own = envs_dir and not envs_dir.startswith(root.rstrip("/") + "/")
    return f"-v {root}:{root} " + (f"-v {envs_dir}:{envs_dir} " if own else "") + ro


def container_setup(
    image: str, root: str, remote: str, assets_home: str | None, envs_dir: str
) -> str:
    """The build step of a recipe beside a container (`envs.driver_lines(build=...)`): setup.sh
    runs inside the image, as it does without a recipe, building into `ENV_DIR` under the host's
    envs store, which the container sees at the same path."""
    env = "".join(f"-e {k} " for k in ENV_VARS)
    inner = shlex.quote("set -a; . ./job.env; set +a; bash setup.sh")
    return (
        f'podman run --rm --name "$cname" --cgroups=disabled --device nvidia.com/gpu=all '
        f"--ipc=host -e CUDA_VISIBLE_DEVICES {env}"
        f"{container_mounts(root, assets_home, envs_dir)}-w {remote} {image} bash -c {inner}"
    )


# Colab's GPU VMs put NVML outside the linker's path, so programs that load it find no card
# (2026-12-25). Does nothing anywhere else, and never fails the job.
COLAB_NVML = """if [ -d /usr/lib64-nvidia ] && ! ldconfig -p | grep -q 'libnvidia-ml.so.1 '; then
  echo /usr/lib64-nvidia > /etc/ld.so.conf.d/zz-colab-nvidia.conf && ldconfig || true
fi
"""


def driver(
    remote: str,
    root: str,
    path: list[str],
    max_hours: float,
    image: str | None,
    build: bool = False,
    assets_home: str | None = None,
    watch: Watch | None = None,
    env: str | None = None,
    envs_dir: str | None = None,
    drive_step: str | None = None,
    colab_gpu: bool = False,
) -> str:
    """The batch script: setup (when `SETUP_OK` does not hold the current `SETUP_KEY`; every time
    in a container), then the plan step (`watch.plan`, when given), then run bounded by
    `max_hours`, then `DONE` holding the exit code. `assets_home` mounts the replicas read-only
    in a container. `watch` (watch.py) samples the run under host-core: outside the time bound
    and, for a container, on the host side of it; None renders neither sampling nor a plan.
    `env` (`envs.driver_lines`) replaces the run-folder setup with the host's environment store
    for a job naming `environment.recipe`; beside a container it runs on the host before the
    container (its build step is `container_setup`), the run's container skips setup and gets the
    store's variables, and `envs_dir` is the store it mounts. `drive_step` (a Drive job's own
    step, drive_spec.JOB_RUN): in a container only that step runs inside; `run.sh`, the Drive
    wrapper, runs around the container on the host, which has the login."""
    step = drive_step if image and drive_step else "run.sh"
    bound = f"timeout --kill-after=5m {int(max_hours * 3600)}s"
    sampler = sampler_lines(watch) if watch else "sample=()"
    plan = watch.plan if watch else None
    if image:  # setup runs in every container (its installs die with it): keep it light
        setup = "" if env else "bash setup.sh || exit $?\n"
        if plan and watch:
            steps = (
                f"set -a; . ./job.env; set +a\n{setup}rc=0; skip=\n"
                f"{plan_lines(plan, watch.plan_dir)}\n"
                '[ $rc = 0 ] || exit $rc\n[ -z "$skip" ] || exit 0\n'
                f'echo "[driver] run $(date -u +%FT%TZ)"\nexec bash {step}\n'
            )
        else:
            steps = (
                "set -a; . ./job.env; set +a; "
                + ("" if env else "bash setup.sh && ")
                + f'echo "[driver] run $(date -u +%FT%TZ)" && bash {step}'
            )
        inner = shlex.quote(steps)
        progress = "-e HOST_CORE_PROGRESS " if watch and watch.telemetry == "sample" else ""
        if env:
            progress += "".join(f"-e {k} " for k in ENV_VARS)
        make = (
            f"""podman image exists {image} || {{ echo "[driver] building {image} (once)"
  mkdir -p build-context && podman build -q -t {image} -f Containerfile build-context || rc=$?; }}
"""
            if build
            else ""
        )
        store = (
            f"""if [ $rc = 0 ]; then
{textwrap.indent(env, "  ")}
fi
"""
            if env
            else ""
        )
        go = 'if [ $rc = 0 ] && [ -z "$skip" ]; then' if env else "if [ $rc = 0 ]; then"
        # the wrapper's shell knows the input cache, which may lie outside the host's root
        inputs = '-v "$DRIVE_CACHE:$DRIVE_CACHE:ro" ' if drive_step else ""
        box = f"""podman run --rm --name "$cname" --cgroups=disabled \\
    --device nvidia.com/gpu=all --ipc=host -e CUDA_VISIBLE_DEVICES {progress}\\
    {container_mounts(root, assets_home, envs_dir if env else None)}{inputs}-w {remote} {image} \\
    bash -c {inner}"""
        launch = f'"${{sample[@]}}" {bound} {box}'
        if drive_step:  # the wrapper starts the container itself (DRIVE_STEP)
            launch = (
                f'export cname\n  "${{sample[@]}}" {bound} '
                f"env DRIVE_STEP={shlex.quote(box)} bash run.sh"
            )
        body = f"""rc=0
{CONTAINER_HYGIENE}
{make}{store}{go}
  echo "[driver] container {image} $(date -u +%FT%TZ) (bounded at {max_hours:g} h)"
  {launch}
  rc=$?
fi
podman rm -f -t 0 --ignore "$cname" >/dev/null 2>&1
trap - TERM"""
    else:
        planned = (
            f"""
if [ $rc = 0 ]; then
{textwrap.indent(plan_lines(plan, watch.plan_dir, bound), "  ")}
fi"""
            if plan and watch
            else ""
        )
        setup = (
            env
            or f"""rc=0; skip=
{SETUP_KEY} || rc=1
if [ $rc = 0 ] && [ "$(cat SETUP_OK 2>/dev/null)" != "$setup_key" ]; then
  echo "[driver] setup $(date -u +%FT%TZ) (key $setup_key)"
  bash setup.sh && echo "$setup_key" > SETUP_OK || rc=$?
fi"""
        )
        body = f"""{setup}{planned}
if [ $rc = 0 ] && [ -z "$skip" ]; then
  echo "[driver] run $(date -u +%FT%TZ) (bounded at {max_hours:g} h)"
  "${{sample[@]}}" {bound} bash run.sh
  rc=$?
fi"""
    lead = f"export PATH={':'.join(path)}:$PATH\n" if path else ""
    return f"""#!/bin/bash
cd {remote}
exec >> run.log 2>&1
{lead}set -a; . ./job.env; set +a
echo "[driver] slurm job ${{SLURM_JOB_ID:-none}}: gpu ${{CUDA_VISIBLE_DEVICES:-none}}, {CPUS} cpu"
{COLAB_NVML if colab_gpu else ""}{GPU_GUARDS}
{sampler}
{body}
{timebox_lines(watch)}echo $rc > DONE.tmp; mv DONE.tmp DONE
exit $rc
"""


def sbatch_args(
    name: str, remote: str, req: dict[str, Any], max_hours: float, nice: int = 0
) -> list[str]:
    # past the driver's own bound, so DONE is always written
    minutes = int(req.get("time_minutes") or int(max_hours * 60) + 15)
    # --no-requeue: a job that crashed the host must not run again after its reboot (GPU_GUARDS)
    args = [
        "sbatch",
        "--parsable",
        "--no-requeue",
        f"--job-name={name}",
        f"--cpus-per-task={req['cpus']}",
    ]
    if nice:
        args.append(f"--nice={nice}")
    if req["gpus"]:
        args.append(f"--gpus={req['gpus']}")
    args += [f"--mem={req['mem_gb']}G", f"--time={minutes}", f"--output={remote}/slurm.out"]
    return [*args, f"--chdir={remote}", f"{remote}/driver.sh"]
