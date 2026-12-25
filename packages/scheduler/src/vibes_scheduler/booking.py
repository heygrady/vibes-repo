"""Booking lines for the shared-resource ledger (owner rule: book heavy work before it starts).

The ledger is a repo's daily log; the line forms are
`- <who>: heavy busy (HH:MM, about N min, ~X GiB peak, GPU|CPU): <what>.` and
`- <who>: heavy free (<when>, <what happened>).` A heavy job is about 2 GiB or more at peak, or
any GPU run. These helpers only format and read lines; writing the log is the caller's.
"""

from __future__ import annotations

import re
from typing import Any

from .tiers import with_gpus

HEAVY_GIB = 2.0
_BUSY = re.compile(r"^- (?P<who>[^:(]+?)(?: \([^)]*\))?: heavy busy\b", re.M)
_FREE = re.compile(r"^- (?P<who>[^:(]+?)(?: \([^)]*\))?: heavy free\b", re.M)


def is_heavy(job: dict[str, Any]) -> bool:
    plan, host = job.get("plan") or {}, with_gpus(job.get("host") or {})
    return bool(host.get("gpus", 1)) or float(plan.get("memory_gib", 0)) >= HEAVY_GIB


def busy_line(who: str, hhmm: str, minutes: int, gib: float, kind: str, what: str) -> str:
    return f"- {who}: heavy busy ({hhmm}, about {minutes} min, ~{gib:g} GiB peak, {kind}): {what}."


def free_line(who: str, when: str, what: str) -> str:
    return f"- {who}: heavy free ({when}, {what})."


def busy_from_job(who: str, hhmm: str, job: dict[str, Any]) -> str:
    """The busy line for a job's own plan: minutes from `max_hours`, peak from `plan.memory_gib`."""
    plan, host = job.get("plan") or {}, with_gpus(job.get("host") or {})
    kind = "GPU" if host.get("gpus", 1) else "CPU"
    minutes = int(round(float(job.get("max_hours", 12)) * 60))
    return busy_line(who, hhmm, minutes, float(plan.get("memory_gib", 0)), kind, job["name"])


def open_busy(log_text: str) -> list[str]:
    """Who has a `heavy busy` line with no later `heavy free` of theirs in this log text."""
    held: list[str] = []
    for line in log_text.splitlines():
        if b := _BUSY.match(line):
            held.append(b["who"].strip())
        elif f := _FREE.match(line):
            who = f["who"].strip()
            if who in held:
                held.remove(who)
    return held
