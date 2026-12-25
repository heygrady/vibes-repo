"""`where <job>`: every host of the repo in one short table, with its tier, whether the job fits it
and why (docs/spec.md, "Where a job fits"). It reads files alone: no connection, no price. A job
that reads a folder only another job left (leftovers.py) is never called a fit: whether a host
still holds it is not in any file."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from . import leftovers, spec, tiers
from .log import die
from .matching import Match, gpu_need, match, problem
from .repo import Repo
from .values import numbers, subst


def needs(job: dict[str, Any]) -> str:
    """What the job asks of a host, in one line."""
    want, plan, tier = job.get("host") or {}, job.get("plan") or {}, tiers.of_job(job)
    if tier:
        said = [f"tier {tier} ({tiers.MEANING[tier]})"]
        if tier == "gpu" and gpu_need(job) == "cuda":
            said.append("CUDA")
    else:
        kinds = {"none": "no GPU", "any": "any GPU", "cuda": "CUDA"}
        said = [f"{kinds.get(gpu_need(job), gpu_need(job))} (no host.tier)"]
    for value, unit in (
        (want.get("gpu_gib"), "GiB of GPU memory"),
        (plan.get("memory_gib"), "GiB of memory"),
        (plan.get("disk_gib"), "GiB of disk"),
        (job.get("max_hours"), "h"),
    ):
        if value is not None:
            said.append(f"{value} {unit}")
    if want.get("system"):
        said.append(f"system packages ({' '.join(want['system'])})")
    return ", ".join(said)


def why(m: Match, tier: str | None) -> str:
    """The reason for one row: every gap, or what makes it fit and what nobody declared."""
    if m.gaps:
        return "; ".join(m.gaps)
    if tier and m.facts.tier:
        first = f"its own tier is {tier}" if m.facts.tier == tier else f"above {tier}"
    else:
        first = "meets what the job states"
    said = [first]
    if m.unknown:
        said.append(f"unknown: {', '.join(m.unknown)}")
    said += m.notes
    if m.facts.spends:
        said.append("spends Compute Units" if m.kind == "colab" else "costs money")
    return "; ".join(said)


def where(
    repo: Repo, job_file: Path, values: dict[str, str], mode: str = "full", as_json: bool = False
) -> int:
    """Print the table; free disk is read when a run starts. Exit 1 when no host is a plain fit."""
    names = repo.hosts()["hosts"]
    try:
        job = numbers(spec.apply_mode(subst(json.loads(job_file.read_text()), values), mode))
        bad = problem(job, names)
        if bad:
            die(f"{job_file.name}: {bad}")
        rows = [match(job, repo.host(name)) for name in names]
        left = leftovers.left_by_another(repo.root, job)
    except ValueError as e:
        die(f"{job_file.name}: {e}")
    if as_json:
        hosts = [
            {
                "host": m.host, "kind": m.kind, "fits": m.fits and not left, "gaps": m.gaps,
                "unknown": m.unknown, "notes": m.notes, "facts": vars(m.facts),
            }
            for m in rows
        ]  # fmt: skip
        body = {"job": job["name"], "mode": mode, "leftovers": left, "hosts": hosts}
        print(json.dumps(body, indent=2))
    else:
        print(f"{job['name']} needs {needs(job)}")
        tier = tiers.of_job(job)
        need = [f"needs {f}, which only another job's leftovers provide" for f in left]
        fits = "?" if left else "yes"
        table = [("HOST", "KIND", "TIER", "FITS", "WHY")] + [
            (
                m.host, m.kind, m.facts.tier or "?", fits if m.fits else "no",
                "; ".join([*need, why(m, tier)]),
            )
            for m in rows
        ]  # fmt: skip
        wide = [max(len(r[i]) for r in table) for i in range(4)]
        for r in table:
            print("  ".join([*(f"{cell:<{w}}" for cell, w in zip(r, wide, strict=False)), r[4]]))
    return 0 if any(m.fits for m in rows) and not left else 1
