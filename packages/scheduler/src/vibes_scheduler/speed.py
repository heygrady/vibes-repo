"""The speed side of the trust ladder (docs/spec.md, the speed profile): what a key's runs say about
how fast the job goes, and a notice before a long full run when it looks worth a `job-dust-off`.

host-core's job doctor prints one `profile:` line when the job times itself (`host_core.Progress`):
its rate, how far it got, where its main loop's time went and with what settings. The trust record
keeps the doctor's report, so the profiles are already there. Everything here is a notice: speed
never changes a level, a verdict or an exit code.
"""

from __future__ import annotations

import calendar
import re
import time
from typing import Any

SHORT_HOURS = 0.5
"""A job known to finish within this is left alone: a review would cost more than it saves."""
WAITING_PERCENT = 25
PROFILE = "profile: "
_COUNTS = re.compile(r", ([\d,]+)(?: of ([\d,]+))? (\S+) in ([\d,]+) s;")
_WAITING = re.compile(r"\bwaiting (\d+)%")


def profile_line(report: str | None) -> str | None:
    """The job doctor's `profile:` line in a kept report, without its label."""
    for line in (report or "").splitlines():
        if line.startswith(PROFILE):
            return line[len(PROFILE) :].strip()
    return None


def latest(runs: list[dict[str, Any]]) -> tuple[dict[str, Any], str] | None:
    """The newest run that holds a profile, and its line."""
    for run in reversed(runs):
        if line := profile_line(run.get("report")):
            return run, line
    return None


def hours_for_all(profile: str) -> float | None:
    """Hours for the profile's whole list at its rate; None when it gives no total or no rate."""
    m = _COUNTS.search(profile)
    if not m or not m[2]:
        return None
    done, total, seconds = (int(m[i].replace(",", "")) for i in (1, 2, 4))
    return total * seconds / done / 3600 if done else None


def longest_full_hours(runs: list[dict[str, Any]]) -> float | None:
    """The longest finished full run a key holds, in hours (None: none with both times)."""
    spans = []
    for r in runs:
        if r.get("mode") != "full" or r.get("exit") is None or r.get("rejudged_by"):
            continue
        try:
            fmt = "%Y-%m-%dT%H:%M:%S%z"
            start, end = time.strptime(r["submitted"], fmt), time.strptime(r["finished"], fmt)
        except (KeyError, TypeError, ValueError):
            continue
        spans.append((calendar.timegm(end) - calendar.timegm(start)) / 3600)
    return max(spans) if spans else None


def notice(runs: list[dict[str, Any]]) -> str | None:
    """What to say before a full run of a key with these runs, or None."""
    held = latest(runs)
    hours = longest_full_hours(runs)
    if hours is None and held and held[0].get("mode") != "smoke":
        hours = hours_for_all(held[1])  # a smoke's list is a sample: its hours say nothing
    if hours is not None and hours < SHORT_HOURS:
        return None
    takes = f" (about {hours:.1f} h)" if hours is not None else ""
    if held is None:
        return (
            f"no speed profile for this job{takes}: nothing shows where its time goes. Worth a "
            "`job-dust-off` before a long run; `host_core.Progress` records the profile"
        )
    run, line = held
    waiting = _WAITING.search(line)
    if waiting and int(waiting[1]) >= WAITING_PERCENT:
        return (
            f"{run['run']} spent {waiting[1]}% of its loop waiting for the next batch{takes}: "
            f"worth a `job-dust-off` before a long run ({line})"
        )
    return f"speed in {run['run']}{takes}: {line}"
