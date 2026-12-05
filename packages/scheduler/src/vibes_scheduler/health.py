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


GHOST_ADVICE = (
    "the host booted after the job started, so no process of it can be alive; it only looks "
    "running. Nothing is cancelled: `stop` it, then `run --resume` (docs/spec.md)"
)


def ghost_scan(squeue_filter: str = "") -> str:
    """A shell fragment printing `ghost <jobid> <name>` for each Slurm job that squeue lists as
    RUNNING though it started before the host's last boot (`btime` of /proc/stat): a reboot kills
    every process, but Slurm may keep the record RUNNING for an hour (2026-11-27: 50+ min, 0% GPU,
    no job process). Reads only; `squeue_filter` narrows it (`-j $j`)."""
    return (
        "boot=$(awk '/^btime/{print $2}' /proc/stat 2>/dev/null); "
        f"SLURM_TIME_FORMAT=%s squeue -h -t R {squeue_filter} -o '%i %j %S' 2>/dev/null | "
        'while read i n s; do [ "$s" -lt "$boot" ] 2>/dev/null && echo "ghost $i $n"; done; true'
    )


def ghost_message(job_id: str, name: str) -> str:
    return f"GHOST: Slurm job {job_id} ({name}) is listed RUNNING but {GHOST_ADVICE}"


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


def warn_ghost(c: Ctx) -> None:
    """Say it (once per run) when the followed job is a ghost; the follower keeps following."""
    run_id = f"{c.sess.get('slurm_job')}@{c.sess.get('launched_at')}"
    if c.sess.get("ghost_said") == run_id:
        return
    ghost = c.ghost()
    if ghost:
        say(f"{ghost}; keeps following")
        c.sess["ghost_said"] = run_id


def health_tick(c: Ctx, due: float | None, now: float) -> float:
    """Say the health line when it is due; returns when the next one is due. The first call (the
    job just seen running) only schedules the first line."""
    if due is None:
        warn_ghost(c)
        return now + HEALTH_FIRST_S
    if now < due:
        return due
    warn_ghost(c)
    h = c.health()
    if h is not None:
        say(health_line(h, c.job.get("stall_minutes", STALL_MINUTES))[0])
    return now + HEALTH_S
