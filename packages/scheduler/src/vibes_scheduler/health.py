"""A running job's health line: memory, swap and output silence, read while it is followed."""

from __future__ import annotations

from typing import TYPE_CHECKING

from .log import say

if TYPE_CHECKING:
    from .host import Ctx

HEALTH_FIRST_S = 120  # first health line this long after the job starts running
HEALTH_S = 600  # then one every this long
STALL_MINUTES = 30  # run.log silent this long: warn (job field `stall_minutes`)
GIB = 1 << 30


def health_line(h: dict[str, int], stall_minutes: float) -> tuple[str, bool]:
    """One line on a running job's health, and whether it needs a look now: memory at 90% of
    its limit, swap in use, or run.log silent for `stall_minutes`. A warning never stops the job:
    a job thrashing in swap or stalled shows here within minutes, not at its time bound
    (2026-11-29: an A/B job swapped for an hour with no output and no line saying so)."""
    limit = h["max"]
    used = f"{h['mem'] / GIB:.1f}" + (f" of {limit / GIB:.0f}" if limit else "") + " GiB"
    text = (
        f"health: memory {used} (peak {h['peak'] / GIB:.1f}), swap {h['swap'] / GIB:.1f} GiB, "
        f"run.log quiet {h['idle'] // 60} min"
    )
    issues = []
    if limit and h["mem"] >= 0.9 * limit:
        issues.append("memory near its limit")
    if h["swap"] >= GIB // 4:
        issues.append("swapping")
    if h["idle"] >= stall_minutes * 60:
        issues.append(f"no output for {h['idle'] // 60} min")
    if issues:
        text = f"WARNING: {', '.join(issues)}: look at the job now (it keeps running). {text}"
    return text, bool(issues)


def health_tick(c: Ctx, due: float | None, now: float) -> float:
    """Say the health line when it is due; returns when the next one is due. The first call (the
    job just seen running) only schedules the first line."""
    if due is None:
        return now + HEALTH_FIRST_S
    if now < due:
        return due
    h = c.health()
    if h is not None:
        say(health_line(h, c.job.get("stall_minutes", STALL_MINUTES))[0])
    return now + HEALTH_S
