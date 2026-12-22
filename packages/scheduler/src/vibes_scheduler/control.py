"""How a job is started, read and stopped on each kind of host: one small interface.

`launch` starts the staged driver, `state` is the queue-style state of the run (`""` not running,
None unreadable), `ended` settles a run the queue no longer lists, and `stop` ends the job. A new
kind of host is a new class here and nothing else has to know.
"""

from __future__ import annotations

import os
import shlex
import time
from typing import TYPE_CHECKING, Any

from . import colab, detached, local_host, serve
from .driver import sbatch_args
from .log import die, say

if TYPE_CHECKING:
    from .host import Ctx
    from .repo import Host

# Slurm job states that mean the job is still queued or running (sacct State column).
ACTIVE_STATES = frozenset(
    {"PENDING", "RUNNING", "REQUEUED", "RESIZING", "SUSPENDED", "CONFIGURING", "COMPLETING"}
)


class SlurmControl:
    """A Slurm host: sbatch, squeue, sacct, scancel."""

    def launch(self, c: Ctx, req: dict[str, Any], hours: float, nice: int) -> None:
        args = shlex.join(sbatch_args(c.name, c.remote, req, hours, nice))
        rc, out = c.sh(f"cd {c.remote} && touch run.log && {args}")
        job_id = out.strip().split(";")[0]
        if rc != 0 or not job_id.isdigit():
            die(f"sbatch failed on the host: {out.strip()[-300:]}")
        c.sh(f"echo {job_id} > {c.remote}/SLURM_JOB")
        c.sess["slurm_job"] = job_id
        c.sess["launched_at"] = time.time()
        what = f"{req['gpus']} gpu, {req['cpus']} cpus, {req['mem_gb']} GB"
        where = f"container {req['container']}" if req["container"] else "host venv"
        say(f"submitted Slurm job {job_id} on {c.host} ({what}; {where}): {c.remote}/run.log")

    def state(self, c: Ctx) -> str | None:
        rc, out = c.sh(
            f"j=$(cat {c.remote}/SLURM_JOB 2>/dev/null) || {{ echo @@nojob; exit 0; }}; "
            "squeue -h -j $j -o '%T %r' 2>/dev/null; echo @@$?"
        )
        if rc != 0 or "@@" not in out:
            return None
        body, _, _ = out.rpartition("@@")
        return body.strip()

    def ended(self, c: Ctx) -> bool | None:
        rc, out = c.sh(
            f"j=$(cat {c.remote}/SLURM_JOB 2>/dev/null) && "
            "sacct -n -X -P -j $j -o State 2>/dev/null | head -1"
        )
        state = out.strip().split()[0] if rc == 0 and out.strip() else ""
        if not state:
            return None
        return state not in ACTIVE_STATES

    def stop(self, c: Ctx) -> bool:
        """True when a server ended cleanly: its outputs are ready to pull."""
        state = c.slurm_state()
        if state is None:
            die(f"cannot read the Slurm queue on {c.host}; nothing cancelled")
        if not state:
            say(f"{c.name} is not queued or running on {c.host}")
            return False
        if serve.is_server(c.job) and "RUNNING" in state and serve.stop_cleanly(c):
            return True
        c.sh(f"scancel $(cat {c.remote}/SLURM_JOB)")
        say(f"cancelled {c.name} on {c.host}")
        return False


class DetachedControl:
    """A plain machine over ssh: a detached driver with a PID file. cpus and mem_gb are not
    enforced, only the driver's bound."""

    def launch(self, c: Ctx, req: dict[str, Any], hours: float, nice: int) -> None:
        detached.launch_detached(c, req)

    def state(self, c: Ctx) -> str | None:
        return detached.process_state(c)

    def ended(self, c: Ctx) -> bool | None:
        return detached.process_ended(c)

    def stop(self, c: Ctx) -> bool:  # the job's processes only: the machine is never stopped
        state = c.slurm_state()
        if state is None:
            die(f"cannot read {c.name}'s process on {c.host}; nothing stopped")
        if not state:
            return self.leftovers(c)
        if serve.is_server(c.job) and serve.stop_cleanly(c):
            return True
        self.end(c)
        return False

    def leftovers(self, c: Ctx) -> bool:
        say(f"{c.name} is not running on {c.host}")
        return False

    def end(self, c: Ctx) -> None:
        c.sh(detached.kill_command(c.remote), 30)
        say(f"stopped {c.name} on {c.host} (the host keeps running)")


class ColabControl(DetachedControl):
    """A Colab VM: stopping the job ends its session."""

    def stop(self, c: Ctx) -> bool:
        if c.slurm_state():
            c.sh(detached.kill_command(c.remote), 30)
        if c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
            colab.stop_session(c.colab_session)
        say(f"stopped {c.name} on {c.host}")
        return False


class LocalControl(DetachedControl):
    """This Mac: `stop` sees every process of the job end before it says so."""

    def leader(self, c: Ctx) -> int | None:
        """The driver's pid, when it is the driver's or nobody's (a reused pid is neither)."""
        rc, out = c.sh(f"cat {c.remote}/PID", 30)
        pid = int(out) if rc == 0 and out.strip().isdigit() else 0
        return pid if pid > 1 and (c.slurm_state() or not _exists(pid)) else None

    def leftovers(self, c: Ctx) -> bool:
        """The driver is gone, but what it started may not be: a session outlives its leader."""
        leader = self.leader(c)
        ended, left = local_host.end_tree(leader) if leader else (0, 0)
        if not ended:
            return super().leftovers(c)
        self.tell(c, ended, left)
        return False

    def end(self, c: Ctx) -> None:
        leader = self.leader(c)
        if leader is None:
            die(f"{c.name}: no PID file in {c.remote}; nothing stopped")
        say(f"stopping {c.name}: it has {local_host.GRACE_S:.0f} s to file what is finished")
        self.tell(c, *local_host.end_tree(leader))

    def tell(self, c: Ctx, ended: int, left: int) -> None:
        if left:
            die(f"{c.name}: {left} of its processes would not end (session {self.leader(c)})")
        say(f"stopped {c.name}: {ended} process(es) ended, none left")


def _exists(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


Control = SlurmControl | DetachedControl


def control_for(conf: Host) -> Control:
    kinds = {"colab": ColabControl, "ssh": DetachedControl, "local": LocalControl}
    return kinds.get(conf.kind, SlurmControl)()
