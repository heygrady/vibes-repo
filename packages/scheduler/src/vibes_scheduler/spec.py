"""The job-file rules the launcher enforces before it submits anything (docs/spec.md).

**Checkpoint** (owner 2026-11-08: "We must save output as we go along. Losing two hours of
output is a big waste"). A job saves output as it goes, or says why not:
- `page_marker` (each finished part holds it and is pulled as it lands): checkpointed;
- `"checkpoint": "short: <why>"`: allowed only with `max_hours` at most `SHORT_HOURS`;
- `"checkpoint": "end-only: <why, and the ticket moving it to shards>"`: a declared exception,
  run with a warning (off policy, visible);
- anything else is refused, naming these three.

**Held**: an `authorization` starting with `HELD` is a drafted, checked job waiting on the
owner's go; it is refused until the file is edited.

**Resource plan** (owner: "memory peak and its driver, disk, CPU or GPU, and the machine, in the
ticket"): the spec carries the same fields so the launcher can see them: `host.mem_gb`,
`host.cpus`, `host.gpus`, `max_hours`, and `plan.memory_gib` with `plan.memory_driver` and
`plan.disk_gib`. Missing ones are a warning, or a refusal in a repo with `requirePlan`.

**Assets**: `"assets": {"<name>": "<version>"}` names the replicas a job reads. Each becomes
`$ASSET_<NAME>` in the job's env; the job is refused unless every one is verified on the host.
"""

from __future__ import annotations

import shlex
from typing import Any

SHORT_HOURS = 0.5
KINDS = ("short:", "end-only:")
HOST_FIELDS = ("mem_gb", "cpus", "gpus")
PLAN_FIELDS = ("memory_gib", "memory_driver", "disk_gib")


def checkpoint_problem(job: dict[str, Any]) -> str | None:
    """None when the job checkpoints or declares why not; else the refusal."""
    if job.get("page_marker"):
        return None
    decl = str(job.get("checkpoint") or "").strip()
    kind = next((k for k in KINDS if decl.startswith(k)), None)
    if kind and len(decl) <= len(kind) + 3:
        return f"`checkpoint` {decl!r} gives no reason"
    if kind == "short:":
        hours = float(job.get("max_hours", 12))
        if hours > SHORT_HOURS:
            return f"`checkpoint: short` needs max_hours <= {SHORT_HOURS} (this job: {hours:g})"
        return None
    if kind == "end-only:":
        return None
    return (
        "the job saves nothing until it ends: give it `page_marker` (parts pulled as they land), "
        f'or declare `"checkpoint": "short: <why>"` (max_hours <= {SHORT_HOURS}) or '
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
    return (
        f"{job['name']} does not checkpoint (no page_marker): --resume would redo it all; --rerun"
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
