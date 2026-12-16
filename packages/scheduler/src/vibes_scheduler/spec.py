"""The job-file rules the launcher enforces before it submits anything (docs/spec.md).

**Checkpoint** (owner 2026-11-08: "We must save output as we go along. Losing two hours of
output is a big waste"). A job saves output as it goes, or says why not:
- `page_marker` (each finished part holds it and is pulled as it lands): checkpointed;
- `"checkpoint": "short: <why>"`: the job is quick, so a rerun loses little. It does not tie
  `max_hours`: that is a runaway backstop, set generously (owner 2026-11-29: "Never kill a job
  just because it passes some arbitrary time limit that was too short");
- `"checkpoint": "end-only: <why, and the ticket moving it to shards>"`: a declared exception,
  run with a warning (off policy, visible);
- `"self_resumes": true` (or a reason): the job writes its own finished shards and its run script
  skips them on a rerun; it counts as saving as it goes, and `--resume` is allowed (it clears
  `DONE` and keeps `outputs_dir` where it is);
- anything else is refused, naming these.

**Held**: an `authorization` starting with `HELD` is a drafted, checked job waiting on the
owner's go; it is refused until the file is edited.

**Resource plan** (owner: "memory peak and its driver, disk, CPU or GPU, and the machine, in the
ticket"): the spec carries the same fields so the launcher can see them: `host.mem_gb`,
`host.cpus`, `host.gpus`, `max_hours`, and `plan.memory_gib` with `plan.memory_driver` and
`plan.disk_gib`. Missing ones are a warning, or a refusal in a repo with `requirePlan`.

**Headroom**: the request (`host.mem_gb`) is at least `HEADROOM` (1.25) times the planned peak
(`plan.memory_gib`), or the job is refused. A job that barely passes its limit hours in is
killed by the memory limit and loses its unsaved work (owner 2026-11-29: "Is this going to
accidentally kill a multiple hour job that goes to barely over the limit many hour in and lose
work?"). `"plan": {"tight": "<why>"}` runs a tighter request with a warning.

**GPU** (the 5090 under WSL; primer `5090-wsl-cuda-jobs.md` in zelda-characters, 2026-12-10): no
job may set `expandable_segments:True` (in its env or its setup or run script): it is broken under
WSL GPU-PV (the same job failed with it and completed without), so it is refused.

**Assets**: `"assets": {"<name>": "<version>"}` names the replicas a job reads. Each becomes
`$ASSET_<NAME>` in the job's env; the job is refused unless every one is verified on the host.
"""

from __future__ import annotations

import shlex
from typing import Any

KINDS = ("short:", "end-only:")
HOST_FIELDS = ("mem_gb", "cpus", "gpus")
PLAN_FIELDS = ("memory_gib", "memory_driver", "disk_gib")


OUTPUTS_FILE = "OUTPUTS"  # in the run folder: where the job's outputs live (retention reads it)


def outputs_declaration(job: dict[str, Any]) -> str:
    """The run's `OUTPUTS` file text, staged with the run so `clean --older-than` needs no job
    file. `elsewhere: <why>` when the job keeps nothing in its run folder: no `outputs_dir`, an
    empty one, or an `outputs_elsewhere` reason (a queue chunk writing into a shared folder with
    its own puller); such a finished run has nothing to lose. Otherwise `dir <outputs_dir>`."""
    why = job.get("outputs_elsewhere")
    if why:
        return f"elsewhere: {' '.join(str(why).split())}\n"
    if not str(job.get("outputs_dir") or "").strip():
        return "elsewhere: the job declares no outputs_dir\n"
    return f"dir {job['outputs_dir']}\n"


def self_resumes(job: dict[str, Any]) -> bool:
    """`"self_resumes": true` (or a reason string): the run script skips shards it already wrote."""
    value = job.get("self_resumes")
    return value is True or (isinstance(value, str) and bool(value.strip()))


def checkpoint_problem(job: dict[str, Any]) -> str | None:
    """None when the job checkpoints or declares why not; else the refusal."""
    if job.get("page_marker"):
        return None
    if self_resumes(job):
        return None
    decl = str(job.get("checkpoint") or "").strip()
    kind = next((k for k in KINDS if decl.startswith(k)), None)
    if kind and len(decl) <= len(kind) + 3:
        return f"`checkpoint` {decl!r} gives no reason"
    if kind in KINDS:
        return None
    return (
        "the job saves nothing until it ends: give it `page_marker` (parts pulled as they land), "
        'or declare `"checkpoint": "short: <why>"` or '
        '`"checkpoint": "end-only: <why and the ticket>"` (docs/spec.md)'
    )


def held(job: dict[str, Any]) -> str | None:
    """The refusal for a job file whose `authorization` starts with `HELD`: the owner's go is an
    edit to the file, never a flag."""
    auth = str(job.get("authorization") or "")
    return f"held, not authorized: {auth}" if auth.startswith("HELD") else None


def end_only_warning(job: dict[str, Any]) -> str | None:
    decl = str(job.get("checkpoint") or "")
    if not job.get("page_marker") and decl.startswith("end-only:"):
        return f"off policy, declared: this job writes only at the end ({decl[9:].strip()})"
    return None


def plan_problems(job: dict[str, Any]) -> list[str]:
    """The resource-plan fields the spec does not state yet (empty: complete)."""
    host, plan = job.get("host") or {}, job.get("plan") or {}
    missing = [f"host.{k}" for k in HOST_FIELDS if k not in host]
    missing += ["max_hours"] if "max_hours" not in job else []
    return missing + [f"plan.{k}" for k in PLAN_FIELDS if k not in plan]


HEADROOM = 1.25


def headroom_problem(job: dict[str, Any]) -> str | None:
    """The refusal (or, with `plan.tight`, the warning) for a memory request with less than
    `HEADROOM` over the planned peak; None when there is room or the fields are not stated."""
    host, plan = job.get("host") or {}, job.get("plan") or {}
    request, peak = host.get("mem_gb"), plan.get("memory_gib")
    if not isinstance(request, int | float) or not isinstance(peak, int | float) or peak <= 0:
        return None
    if request >= HEADROOM * peak:
        return None
    return (
        f"host.mem_gb {request:g} is under {HEADROOM:g}x the planned peak plan.memory_gib "
        f"{peak:g} (needs {HEADROOM * peak:g}): a job a little over its peak is killed at the "
        'memory limit; raise mem_gb, or declare `"plan": {"tight": "<why>"}` (docs/spec.md)'
    )


THREAD_VARS = (
    "OMP_NUM_THREADS",
    "MKL_NUM_THREADS",
    "OPENBLAS_NUM_THREADS",
    "NUMEXPR_NUM_THREADS",
    "VECLIB_MAXIMUM_THREADS",
)


def thread_caps(job: dict[str, Any], cpus: int) -> dict[str, str]:
    """Per-worker BLAS and OpenMP thread caps: the Slurm request's cpus divided by the job's
    workers (`host.workers`, else the `WORKERS` env of the job, else 1), at least 1. Without caps
    every worker spawns a thread per core (2026-11-16: 10 workers x 34 threads, load 111). The job's
    own `env` wins, so an override is on purpose."""
    host, env = job.get("host") or {}, job.get("env") or {}
    raw = host.get("workers") or env.get("WORKERS") or 1
    workers = int(raw) if str(raw).isdigit() and int(raw) > 0 else 1
    return dict.fromkeys(THREAD_VARS, str(max(1, int(cpus) // workers)))


def requires_check(job: dict[str, Any]) -> str:
    """A shell line printing `missing <path>` for each host path in the job's `requires` that
    does not exist (`$ASSET_<NAME>` and the other job env names expand on the host)."""
    parts = [f'test -e "{p}" || echo "missing {p}"' for p in job.get("requires", [])]
    return "; ".join(parts) or "true"


def resume_problem(job: dict[str, Any]) -> str | None:
    """`--resume` continues over finished parts: only a job that writes parts can."""
    if job.get("page_marker") or str(job.get("checkpoint", "")).startswith("short:"):
        return None
    if self_resumes(job):
        return None
    return (
        f"{job['name']} does not checkpoint (no page_marker, no self_resumes): --resume would "
        "redo it all; --rerun"
    )


def env_name(name: str) -> str:
    return "ASSET_" + name.upper().replace("-", "_")


def asset_env(job: dict[str, Any], home: str) -> dict[str, str]:
    """`$ASSET_<NAME>` -> the replica's path on the host, for each asset the job names."""
    return {env_name(n): f"{home}/{n}/{v}" for n, v in sorted((job.get("assets") or {}).items())}


def asset_check(job: dict[str, Any], home: str) -> str:
    """A shell line printing `missing <name>@<version>` for each replica that is not verified."""
    parts = [
        f"test -f {shlex.quote(f'{home}/{n}/{v}/VERIFIED')} || echo missing {n}@{v}"
        for n, v in sorted((job.get("assets") or {}).items())
    ]
    return "; ".join(parts) or "true"


WSL_BROKEN = "expandable_segments:True"


def script_problems(job: dict[str, Any], texts: dict[str, str]) -> list[str]:
    """`expandable_segments:True` in the job's env or in any of its scripts (`texts`: name to
    text). Each finding is a refusal: it is broken under WSL GPU-PV."""
    found = [
        f"env {key}" for key, value in (job.get("env") or {}).items() if WSL_BROKEN in str(value)
    ]
    found += [name for name, text in texts.items() if WSL_BROKEN in text]
    return [
        f"{where} sets {WSL_BROKEN}, which is broken under WSL GPU-PV (it failed the job or took "
        "the card down); delete it, nothing replaces it (docs/spec.md)"
        for where in found
    ]


def telemetry_mode(job: dict[str, Any]) -> str:
    """How the run is sampled (docs/spec.md, `telemetry`): "sample" (absent or true: the driver
    runs `run.sh` under `host-core sample`), "off" (false, with `telemetry_reason`), "self" (the
    run script samples itself), or "invalid"."""
    value = job.get("telemetry")
    if value is None or value is True:
        return "sample"
    if value is False:
        return "off"
    return "self" if value == "self" else "invalid"


def telemetry_problem(job: dict[str, Any]) -> str | None:
    """The refusal for a `telemetry` field the driver cannot honour; None when it is fine."""
    mode = telemetry_mode(job)
    if mode == "invalid":
        return (
            f"`telemetry` {job.get('telemetry')!r} is not one of absent (sample), false (with "
            '`telemetry_reason`) or "self" (docs/spec.md)'
        )
    if mode == "off" and not str(job.get("telemetry_reason") or "").strip():
        return "`telemetry: false` needs a `telemetry_reason` saying why the run is not sampled"
    return None


def ladder_exempt(job: dict[str, Any]) -> bool:
    """A spec that declares `"ladder": false` (with `ladder_reason`) is outside the trust ladder:
    a utility job (a code snapshot, a sync) whose smoke run would be the run itself."""
    return job.get("ladder") is False


def ladder_problem(job: dict[str, Any]) -> str | None:
    """The refusal for a `ladder` field the launcher cannot honour; None when it is fine."""
    if "ladder" in job and job["ladder"] is not False:
        return "`ladder` is absent (the job climbs the trust ladder) or false with `ladder_reason`"
    if job.get("ladder") is False and not str(job.get("ladder_reason") or "").strip():
        return "`ladder: false` needs a `ladder_reason` saying why the job is outside the ladder"
    return None


def code_version_warning(job: dict[str, Any]) -> str | None:
    """A warning for a laddered spec with no `code_version`: its trust key then digests the
    setup and run scripts, so a routine script edit starts trust over (docs/spec.md)."""
    if job.get("ladder") is False or str(job.get("code_version") or "").strip():
        return None
    return (
        "no `code_version`: any edit to its scripts starts trust over; declare one (a date) and "
        "bump it only when a change can move what the job uses on the host"
    )


def disk_hygiene_warnings(job: dict[str, Any], texts: dict[str, str]) -> list[str]:
    """Friendly, zero-false-alarm warnings for common disk-churn mistakes in job scripts:
    `UV_LINK_MODE=copy` (host settings own link mode) and double-staged epoch checkpoints."""
    warnings: list[str] = []
    if (job.get("env") or {}).get("UV_LINK_MODE") == "copy":
        warnings.append(
            "env sets UV_LINK_MODE=copy: remove it so host settings inject UV_LINK_MODE=hardlink"
        )
    for name, text in texts.items():
        if "UV_LINK_MODE=copy" in text:
            warnings.append(
                f"{name} sets UV_LINK_MODE=copy: remove it so host settings inject hardlink mode"
            )
        if 'cp -r "$run"' in text and "checkpoints" in text and "out/$" in text:
            warnings.append(
                f"{name} stages epochs into out/ and copies $run into checkpoints/: "
                "stage only the chosen epoch once via mv and prune dead epochs on the host"
            )
    return warnings


def plan_command_problem(job: dict[str, Any]) -> str | None:
    """`plan_command`, when present, is a non-empty shell command (docs/spec.md, the plan step)."""
    if "plan_command" not in job:
        return None
    value = job["plan_command"]
    if isinstance(value, str) and value.strip():
        return None
    return "`plan_command` must be a non-empty shell command (docs/spec.md, the plan step)"


MODES = ("smoke", "burnin", "full")  # the proving ladder's run modes (trust.py)
BURNIN_HOURS = 10 / 60  # a burn-in's default time box, when its mode sets no max_hours
MODE_LOCKED = ("name", "modes")  # fields a mode may not override


def apply_mode(job: dict[str, Any], mode: str) -> dict[str, Any]:
    """The job for one run mode (docs/spec.md, the trust ladder): `modes.<mode>` merged over the
    spec (a dict field such as `env` or `host` merges key by key, anything else replaces), and
    `modes` dropped. A smoke or burn-in run is its own run: `name` and `download_to` get
    `-smoke`/`-burnin` (a mode may set its own `download_to`). A burn-in with no `max_hours` of its
    own is time-boxed at `BURNIN_HOURS`. Raises ValueError for an unknown mode, a malformed
    `modes`, or a smoke run whose spec does not say how it samples (`modes.smoke`; a server job's
    smoke is its health check and probe, serve.py)."""
    if mode not in MODES:
        raise ValueError(f"mode {mode!r} is not one of {', '.join(MODES)}")
    modes = job.get("modes") or {}
    if not isinstance(modes, dict) or any(
        k not in MODES or not isinstance(v, dict) for k, v in modes.items()
    ):
        raise ValueError(f"`modes` must map {', '.join(MODES)} to objects of spec fields")
    over = dict(modes.get(mode) or {})
    locked = [k for k in MODE_LOCKED if k in over]
    if locked:
        raise ValueError(f"modes.{mode} may not set {', '.join(locked)}")
    if mode == "smoke" and not over and not isinstance(job.get("serve"), dict):
        raise ValueError(
            "a smoke run needs `modes.smoke` saying how it runs a 5-10% sample (env, args)"
        )
    out = {k: v for k, v in job.items() if k != "modes"}
    for key, value in over.items():
        base = out.get(key)
        both = isinstance(base, dict) and isinstance(value, dict)
        out[key] = {**base, **value} if both else value
    if mode != "full":
        out["name"] = f"{job['name']}-{mode}"
        if "download_to" not in over and out.get("download_to"):
            out["download_to"] = f"{str(out['download_to']).rstrip('/')}-{mode}"
    if mode == "burnin" and "max_hours" not in over:
        out["max_hours"] = BURNIN_HOURS
    return out


def modes_problems(job: dict[str, Any]) -> list[str]:
    """`apply_mode`'s refusal for each mode the spec declares (`doctor` reports them)."""
    declared = job.get("modes")
    found = []
    for mode in ["full", *(declared if isinstance(declared, dict) else [])]:
        try:
            apply_mode(job, mode)
        except ValueError as e:
            found.append(f"--mode {mode}: {e}")
    return found
