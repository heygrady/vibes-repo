"""`vibes-scheduler doctor`'s design advice (docs/spec.md, the trust ladder): what makes a job easy
to prove and cheap to run on the 5090, said before launch. Advice only, never a gate: it prints
`advice <job>: ...` lines and changes no exit code (the doctor's refusals are `FAIL`).

- **No smoke mode** (`modes.smoke`, or a `serve` probe): the first run is then the full one.
- **A smoke that is the whole job**: `modes.smoke` changes nothing but the time, and the time is
  shorter than the job's own full runs (with no history: under a quarter of `max_hours`), so it can
  only be cut off. A script that reads `$JOB_MODE` takes its own sample and is left alone.
- **No resume** (`self_resumes`, `page_marker`, or a script that mentions resuming): a killed run
  starts over.
- **A memory plan without a measured driver**: `plan.memory_gib` with no `memory_driver`, or one
  that names no measurement (burn-in, smoke, measured, peak).
- **Steps without declared kinds**: a script that marks steps (`mark_step`, `HOST_CORE_STEPS`)
  needs the spec's `steps: [{"name", "kind": "gpu"|"cpu"}]`, so the doctor knows which steps use
  the GPU.
- **A `max_hours` too tight** (`share-the-5090`: generous, at least 3x the run and 2 hours): under
  2 hours, or under 3x the longest full run the key has recorded.
"""

from __future__ import annotations

import re
from typing import Any

from . import spec

MEASURED = re.compile(r"measur|burn-?in|smoke|peak|observed|profil", re.IGNORECASE)
RESUMES = re.compile(r"resum|skip(s|ping)? (finished|done|existing)|already (done|exist)", re.I)
MARKS_STEPS = re.compile(r"mark_step|HOST_CORE_STEPS")
MIN_HOURS = 2.0
GENEROUS = 3.0


def design_advice(
    job: dict[str, Any], texts: dict[str, str], longest_full_hours: float | None = None
) -> list[str]:
    """Design advice for a raw spec and its script texts; `longest_full_hours` is the longest full
    run the trust file holds for the spec's key (None: no history)."""
    if spec.ladder_exempt(job):
        return []
    advice: list[str] = []
    serves = isinstance(job.get("serve"), dict)
    modes: dict[str, Any] = job["modes"] if isinstance(job.get("modes"), dict) else {}
    if "smoke" not in modes and not serves:
        advice.append(
            "no smoke mode: add `modes.smoke` (env or args for a 5-10% sample) so the plumbing is "
            "proved before a full run"
        )
    scripts = "\n".join(texts.values())
    if whole := _whole_job_smoke(
        modes.get("smoke"), scripts, job.get("max_hours"), longest_full_hours
    ):
        advice.append(whole)
    if not (job.get("self_resumes") or job.get("page_marker") or RESUMES.search(scripts)) and (
        not serves
    ):
        advice.append(
            "no resume: nothing says the job skips finished work (`self_resumes`, `page_marker`, "
            "or a script that resumes); a killed run starts over"
        )
    plan: dict[str, Any] = job["plan"] if isinstance(job.get("plan"), dict) else {}
    if plan.get("memory_gib") is not None and not MEASURED.search(str(plan.get("memory_driver"))):
        advice.append(
            "the memory plan has no measured driver: say in `plan.memory_driver` which smoke or "
            "burn-in measured the peak (no idea of the peak means measuring first)"
        )
    if MARKS_STEPS.search(scripts):
        steps = job.get("steps")
        good = isinstance(steps, list) and steps and all(_kind_ok(s) for s in steps)
        if not good:
            advice.append(
                "the scripts mark steps but the spec declares none: add "
                '`steps: [{"name": "...", "kind": "gpu"|"cpu"}]` so each step is judged by what '
                "it uses"
            )
    hours = job.get("max_hours")
    if isinstance(hours, int | float) and not isinstance(hours, bool):
        if hours < MIN_HOURS:
            advice.append(
                f"max_hours {hours:g} is tight: the backstop is generous, at least {MIN_HOURS:g} h "
                f"and {GENEROUS:g}x the run (share-the-5090)"
            )
        elif longest_full_hours and hours < GENEROUS * longest_full_hours:
            advice.append(
                f"max_hours {hours:g} is under {GENEROUS:g}x the longest recorded full run "
                f"({longest_full_hours:.1f} h): raise it to at least "
                f"{GENEROUS * longest_full_hours:.0f}"
            )
    return advice


def _whole_job_smoke(smoke: Any, scripts: str, full: Any, longest: float | None) -> str | None:
    if not isinstance(smoke, dict) or not smoke or set(smoke) - {"max_hours", "max_minutes"}:
        return None
    hours, full = _hours(smoke.get("max_hours")), _hours(full) or 0
    if hours is None or "JOB_MODE" in scripts:
        return None
    needs = longest or full / 4
    if hours >= needs:
        return None
    said = f"a full run took {longest:.1f} h" if longest else f"`max_hours` is {full:g}"
    return (
        f"the smoke is the whole job with {hours:g} h to do it in ({said}): give it a small sample "
        "(`modes.smoke.env`, `only` on its inputs, or `$JOB_MODE` in the script)"
    )


def _hours(value: Any) -> float | None:
    """A number, or the default inside `${SMOKE_HOURS:-0.25}`."""
    held = re.fullmatch(r"(?:\$\{\w+:-)?([\d.]+)\}?", str(value).strip())
    return float(held[1]) if held else None


def _kind_ok(step: Any) -> bool:
    return isinstance(step, dict) and bool(step.get("name")) and step.get("kind") in ("gpu", "cpu")
