"""Job control with no Slurm: the driver runs as a detached process with a PID file.

Hosts of kind `colab`, `ssh` and `local` (`Host.is_detached`) start `driver.sh` under `setsid` in
the run folder, record its PID in `<run>/PID`, and read the job's state with `kill -0`. The driver
bounds its own run (`max_hours`) and writes `DONE`, as under Slurm. `stop` signals the whole process
group (setsid makes the driver its leader), so the job's children end with it.

On a `local` host perl makes the session (macOS has no `setsid`), and the driver's start time is
kept beside its PID: a Mac restarts and reuses pids, and a job's old pid may be somebody's editor.

An `ssh` or `local` host runs one job at a time: `refuse_if_busy` names the other live runs before
a submit.
"""

from __future__ import annotations

import time
from typing import Any

from .log import die, say

START = "PID_START"  # the driver's start time, on a `local` host
PS_START = 'LC_ALL=C TZ=UTC ps -o lstart= -p "$p" 2>/dev/null'
SETSID = "perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV or die'"


def alive(run_dir: str, local: bool = False) -> str:
    """A shell test: the run's driver, `$p`, is alive."""
    same = f'[ "$({PS_START})" = "$(cat {run_dir}/{START} 2>/dev/null)" ] && ' if local else ""
    return f'{same}kill -0 "$p" 2>/dev/null'


def launch_detached(c: Any, req: dict[str, Any]) -> str:
    """Start `driver.sh` detached on the host (no Slurm), recording its PID."""
    setsid, start = "setsid", ""
    if c.conf.is_local:
        setsid, start = SETSID, f"p=$!; {PS_START} > {START}; "
    rc, out = c.sh(
        f"cd {c.remote}; touch run.log; "
        f"{setsid} bash driver.sh > slurm.out 2>&1 </dev/null & {start}echo $! > PID; cat PID",
        timeout=30,
    )
    pid = out.strip().splitlines()[-1].strip() if out.strip() else ""
    if rc != 0 or not pid.isdigit():
        die(f"detached launch failed on {c.host}: {out.strip()[-300:]}")
    c.sess["pid"] = pid
    if c.colab_session:
        c.sess["colab_pid"] = pid
        c.sess["colab_session"] = c.colab_session
    c.sess["launched_at"] = time.time()
    where = f" (session {c.colab_session})" if c.colab_session else ""
    say(f"started detached pid {pid} on {c.host}{where}: {c.remote}/run.log")
    return pid


def process_state(c: Any) -> str | None:
    """Queue-style state for a detached job: 'RUNNING', '', or None on ssh failure."""
    rc, out = c.sh(
        f"p=$(cat {c.remote}/PID 2>/dev/null) || {{ echo @@nopid; exit 0; }}; "
        f"{alive(c.remote, c.conf.is_local)} && echo RUNNING; echo @@0",
        timeout=30,
    )
    if rc != 0 or "@@" not in out:
        return None
    body, _, _ = out.rpartition("@@")
    return body.strip()


def process_ended(c: Any) -> bool | None:
    """True when PID is recorded and no longer alive, False when alive, None when unknown."""
    rc, out = c.sh(
        f"p=$(cat {c.remote}/PID 2>/dev/null) || exit 1; "
        f"{alive(c.remote, c.conf.is_local)} && echo alive || echo dead",
        timeout=30,
    )
    if rc != 0:
        return None
    word = out.strip().splitlines()[-1].strip() if out.strip() else ""
    if word == "dead":
        return True
    if word == "alive":
        return False
    return None


def kill_command(remote: str) -> str:
    """Signal every process in the run's session, else its process group, else the PID alone.
    The driver starts with `setsid`, so its pid is the session id; `timeout` (the driver's
    max_hours guard) puts the job in a process group of its own, which a group kill misses
    (2026-12-19: a stopped smoke left paddle_run.sh and its OCR client running on the pod)."""
    return (
        f"p=$(cat {remote}/PID 2>/dev/null) && "
        '{ pkill -TERM -s "$p" 2>/dev/null || kill -TERM -- -"$p" 2>/dev/null || '
        'kill "$p" 2>/dev/null; }; true'
    )


def live_runs_script(root: str, show: str = "live ${d##*/}", local: bool = False) -> str:
    """A shell fragment echoing `show` (default `live <run>`; `$p` is the pid) for each run under
    `<root>/runs` whose PID is alive and which has not written DONE (a PID file left by a
    finished run may name a recycled pid)."""
    return (
        f'for f in {root}/runs/*/PID; do [ -f "$f" ] || continue; d=${{f%/PID}}; '
        '[ -f "$d/DONE" ] && continue; p=$(cat "$f" 2>/dev/null); '
        f'[ -n "$p" ] && {alive("$d", local)} && echo "{show}"; done'
    )


def live_runs(c: Any) -> list[str] | None:
    """The runs with a live driver on the host; None when the host could not be read."""
    rc, out = c.sh(live_runs_script(c.root, local=c.conf.is_local) + "; echo @@0", 30)
    if rc != 0 or "@@0" not in out:
        return None
    return [line.split(" ", 1)[1] for line in out.splitlines() if line.startswith("live ")]


def refuse_if_busy(c: Any) -> None:
    """An `ssh` or `local` host runs one job at a time: refuse the submit while another run's driver
    is alive. A running background job (the repo's `yield` prefix) does not block a foreground one:
    it is told to step aside (`commands.signal_yield`)."""
    live = live_runs(c)
    if live is None:
        die(f"cannot read the running jobs on {c.host}; not submitting (one may be running)")
    sig = c.repo.yield_signal
    # a foreground job passes running background ones (they yield); a background job passes none
    passes = sig.prefix if sig and not c.name.startswith(sig.prefix) else None
    blockers = [n for n in live if n != c.name and not (passes and n.startswith(passes))]
    if blockers:
        die(
            f"{c.host} runs one job at a time and {', '.join(blockers)} is running there: "
            "wait for it, or `stop` it first"
        )
