"""The trust key (trust.py, the module docstring's key rules): a digest of what shapes a job's
resources, and the older digests a record carries over from."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any

from .values import subst

# Spec fields that describe a job without changing what runs on the host: an edit to them keeps
# the trust key. Top level and in each mode; `plan` keeps its numbers and drops its prose.
DESCRIPTIVE = frozenset(
    {
        "about",
        "authorization",
        "checkpoint",
        "ladder_reason",
        "telemetry_reason",
        "outputs_elsewhere",
        "drive_reason",
        "not_on",
    }
)
PLAN_PROSE = frozenset({"memory_driver"})
HOST_MATCHING = frozenset({"tier"})  # where a job may run, not what it uses there


def _strip(job: dict[str, Any]) -> dict[str, Any]:
    """The spec (or one mode) without the `host` fields that only match it to a host."""
    host = job.get("host")
    if not isinstance(host, dict) or not HOST_MATCHING & host.keys():
        return job
    return {**job, "host": {k: v for k, v in host.items() if k not in HOST_MATCHING}}


def _behaviour(job: dict[str, Any]) -> dict[str, Any]:
    """The spec without its descriptive fields (the digest two specs share when only their scripts
    differ: `spec_digest`, and the key of scheduler 0.14-0.17)."""
    out = {k: v for k, v in _strip(job).items() if k not in DESCRIPTIVE}
    if isinstance(out.get("plan"), dict):
        out["plan"] = {k: v for k, v in out["plan"].items() if k not in PLAN_PROSE}
    if isinstance(out.get("modes"), dict):
        out["modes"] = {
            m: _behaviour(v) if isinstance(v, dict) else v for m, v in out["modes"].items()
        }
    return out


def _canonical(job_file: Path) -> bytes:
    """The spec file's behaviour as canonical JSON (sorted keys, no whitespace)."""
    raw = json.loads(job_file.read_text())
    return json.dumps(_behaviour(raw), sort_keys=True, separators=(",", ":")).encode()


# What moves a job's resource use, and so what its baselines are about (trust rework, owner
# 2026-12-17: "a check that crudely checks for file modification is not ideal"). Top-level spec
# fields kept whole; `plan` keeps its numbers; `env` keeps the names `SHAPING_ENV` matches (or the
# spec's `trust_env` list); modes keep the same projection. Everything else (scripts, paths,
# prose, ordinary env values, `max_hours`) keeps the key.
SHAPING = ("name", "host", "assets", "steps", "serve", "ladder", "telemetry")
SHAPING_PLAN = ("memory_gib", "tight")  # not `disk_gib`: what fits on a host proves nothing new
SHAPING_ENV = re.compile(
    "MODEL|WORKER|BATCH|PARALLEL|CONCURR|THREAD|SHARD|SOURCE|LIMIT|SAMPLE|FRACTION|SIZE|MEM|VRAM"
    "|GPU|CUDA|DTYPE|PRECISION|QUANT|CHUNK|MAX_|NUM_|N_|EPOCH|SEQ|CTX|TOKEN|LEN|NPROC|CPU",
    re.IGNORECASE,
)


def shaping(
    job: dict[str, Any], *, top: bool = True, plan: tuple[str, ...] = SHAPING_PLAN
) -> dict[str, Any]:
    """The resource-shaping projection of a raw spec: what the trust key covers."""
    job = _strip(job)
    extra = {str(n) for n in job.get("trust_env") or []}
    out: dict[str, Any] = {k: job[k] for k in SHAPING if k in job and (top or k != "name")}
    if isinstance(job.get("plan"), dict):
        out["plan"] = {k: v for k, v in job["plan"].items() if k in plan}
    if isinstance(job.get("env"), dict):
        out["env"] = {
            k: v for k, v in job["env"].items() if k in extra or SHAPING_ENV.search(str(k))
        }
    if top and isinstance(job.get("modes"), dict):
        out["modes"] = {
            m: shaping(v, top=False, plan=plan) if isinstance(v, dict) else v
            for m, v in job["modes"].items()
        }
    drive = job.get("drive")
    if top and isinstance(drive, dict) and drive.get("run") and "name" in out:
        # `sizes-7` filing run 7 is the job `sizes`: a new run is not a new job to prove
        out["name"] = str(out["name"]).removesuffix(f"-{drive['run']}")
    return {k: v for k, v in out.items() if v not in ({}, [], None)}  # absent == empty


def _digest(spec_bytes: bytes, repo_root: Path, job: dict[str, Any]) -> str:
    """The digest of scheduler <= 0.17: the spec bytes plus `code_version`, else the scripts."""
    h = hashlib.sha256(spec_bytes)
    version = str(job.get("code_version") or "").strip()
    if version:
        h.update(b"\0code_version\0" + version.encode())
    else:
        for field in ("setup_script", "run_script"):
            path = repo_root / str(job.get(field) or "")
            if job.get(field) and path.is_file():
                h.update(f"\0{field}\0".encode() + path.read_bytes())
    return h.hexdigest()[:16]


def disk_key(job: dict[str, Any]) -> str:
    """The key of scheduler 0.18-0.37.2, which `plan.disk_gib` entered."""
    return _shaped(job, ("memory_gib", "disk_gib", "tight"))


def trust_key(repo_root: Path, job_file: Path, job: dict[str, Any]) -> str:
    """The digest trust is kept under: the spec's resource-shaping projection (`shaping`, with the
    `--set` values in) plus its
    `code_version` when declared (the manual "I changed resource behaviour" switch). Scripts do
    not enter it."""
    return _shaped(job, SHAPING_PLAN)


def _shaped(job: dict[str, Any], plan: tuple[str, ...]) -> str:
    seen = json.dumps(shaping(job, plan=plan), sort_keys=True, separators=(",", ":"))
    h = hashlib.sha256(seen.encode())
    version = str(job.get("code_version") or "").strip()
    if version:
        h.update(b"\0code_version\0" + version.encode())
    return h.hexdigest()[:16]


def behaviour_key(repo_root: Path, job_file: Path, job: dict[str, Any]) -> str:
    """The key of scheduler 0.14-0.17: the whole spec's behaviour plus `code_version` or scripts."""
    return _digest(_canonical(job_file), repo_root, job)


def legacy_key(repo_root: Path, job_file: Path, job: dict[str, Any]) -> str:
    """The same spec's key under the oldest digest, the raw file bytes (scheduler <= 0.13)."""
    return _digest(job_file.read_bytes(), repo_root, job)


def spec_digest(job_file: Path) -> str:
    """The spec's behaviour digest: two keys sharing it differ only in their scripts."""
    return hashlib.sha256(_canonical(job_file)).hexdigest()[:16]


def key_for(repo_root: Path, job_file: Path, values: dict[str, str]) -> str:
    """`trust_key` for a job file read raw (no host needed): what `trust <job>` prints."""
    job = subst(json.loads(job_file.read_text()), values)
    return trust_key(repo_root, job_file, job)


def prior_keys(repo_root: Path, job_file: Path, job: dict[str, Any]) -> list[str]:
    """The same spec's keys under the older digests, newest first: the one with the planned disk in
    it (`disk_key`), the scheduler 0.14-0.17 key (`behaviour_key`), then the raw-bytes one
    (`legacy_key`). Their records carry over."""
    return [
        disk_key(job),
        behaviour_key(repo_root, job_file, job),
        legacy_key(repo_root, job_file, job),
    ]


def prior_keys_for(repo_root: Path, job_file: Path, values: dict[str, str]) -> list[str]:
    """`prior_keys` for a job file read raw: what `trust <job>` carries over."""
    return prior_keys(repo_root, job_file, subst(json.loads(job_file.read_text()), values))
