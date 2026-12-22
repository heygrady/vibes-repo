"""Follow a running job from here: its log lines, its finished folders, and how it ended.

The follower is only a reader. Lost network is waited out, and leaving it never stops the job.
"""

from __future__ import annotations

import time

from .collect import failed_line, pull_finished
from .health import health_tick
from .host import Ctx
from .log import say
from .pull import sync_outputs

POLL_S = 30
POLL_LOCAL_S = 3  # reading this machine costs nothing
SYNC_S = 300


GONE_POLLS = 3  # unlisted polls with no accounting answer before a job counts as gone


def gone_verdict(ended: bool | None, unlisted: int) -> str:
    """Whether a job squeue no longer lists has ended: "gone" when Slurm accounting says it
    ended, "running" when accounting says it is still active, "wait" while accounting cannot say
    and fewer than GONE_POLLS earlier polls also missed it (a squeue blip is not an ending)."""
    if ended is True:
        return "gone"
    if ended is False:
        return "running"
    return "gone" if unlisted + 1 >= GONE_POLLS else "wait"


# `follow` returns this when its `Watchdog` says the host is gone (a Colab session Colab ended):
# nothing is left to pull, and the caller (the queue loop) starts the chunk again.
SESSION_LOST = 75
LOST_POLLS = 20  # host read failures in a row (10 min at POLL_S) before the watchdog is asked


class Watchdog:
    """What a long follower is told (the queue loop's hooks; plain `follow` needs none): each
    run.log line, and after LOST_POLLS failed reads in a row, whether the host is gone for good."""

    def line(self, text: str) -> None:
        return None

    def lost(self) -> bool:
        return False


def follow(c: Ctx, watchdog: Watchdog | None = None) -> int:
    """Tail run.log and pull finished folders until DONE. Network loss is waited out, unless the
    `watchdog` says the host is gone (`SESSION_LOST`)."""
    last_lines, last_sync, last_state, unlisted, failed = 0, 0.0, "", 0, 0
    next_health: float | None = None
    poll_s = POLL_LOCAL_S if c.conf.is_local else POLL_S
    while True:
        rc, out = c.sh(f"cat {c.remote}/DONE 2>/dev/null; echo @@; wc -l < {c.remote}/run.log", 30)
        if rc != 0 or "@@" not in out:
            failed += 1
            if watchdog and failed % LOST_POLLS == 0 and watchdog.lost():
                say(f"the host is gone ({failed} failed reads): {c.name} ends here")
                return SESSION_LOST
            say(f"host read failed (ssh {rc}); retrying. The job keeps running on the host")
            time.sleep(poll_s)
            continue
        failed = 0
        done, _, lines = out.partition("@@")
        lines = lines.strip()
        if lines.isdigit() and int(lines) > last_lines:
            _, tail = c.sh(f"tail -n {min(15, int(lines) - last_lines)} {c.remote}/run.log", 30)
            for line in tail.splitlines():
                print("  | " + line[:220], flush=True)
                if watchdog:
                    watchdog.line(line)
            last_lines = int(lines)
        if done.strip():
            first = done.strip().split()[0]
            code = int(first) if first.isdigit() else 1
            say(f"job finished with exit code {code}" if code == 0 else failed_line(c.name, code))
            return code
        state = c.slurm_state()
        if state is None:
            say("queue read failed; retrying. The job keeps running on the host")
            time.sleep(poll_s)
            continue
        if not state and c.sh(f"test -f {c.remote}/DONE", 30)[0] == 0:
            continue  # it finished between the two reads: the next pass reads DONE
        if not state:
            verdict = gone_verdict(c.slurm_ended(), unlisted)
            unlisted += 1
            if verdict == "running":
                say("squeue does not list the job but Slurm accounting says it is active; waiting")
            if verdict != "gone":
                time.sleep(poll_s)
                continue
            # gone from the queue without DONE: Slurm killed it (time, memory) or it was cancelled
            _, tail = c.sh(f"tail -n 5 {c.remote}/slurm.out 2>/dev/null", 30)
            say(f"the Slurm job left the queue without DONE: {tail.strip() or 'no slurm.out'}")
            return 1
        unlisted = 0
        if state != last_state:
            say(f"slurm: {state}")
            last_state = state
        if state.startswith("RUNNING"):
            next_health = health_tick(c, next_health, time.time())
        if time.time() - last_sync > c.job.get("page_pull_seconds", SYNC_S):
            try:
                if not c.job.get("drive"):
                    pull_finished(c)
                    sync_outputs(c.sess, c.job, c.local_root)
            except Exception as e:
                say(f"periodic output sync failed: {type(e).__name__}: {e}")
            last_sync = time.time()
        time.sleep(poll_s)
