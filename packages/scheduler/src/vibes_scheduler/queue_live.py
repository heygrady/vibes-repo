"""`vibes-scheduler queue run|status` on the real world: steps are `commands.run` on the host, the
ladder comes from the trust file, the mirror goes through the Mac's rclone
(docs/scheduler.md#queue-jobs). The loop itself is `queue_loop`."""

from __future__ import annotations

import json
import os
import shlex
import subprocess
import time
from pathlib import Path
from typing import Any

from vibes_store import drive

from . import colab, commands, follow, processes, trust
from .host import Ctx
from .log import say
from .queue_host import WAIT_PHRASE
from .queue_loop import QueueState, Step, drive_queue, mirror_once
from .queue_spec import QUEUE_DIR, QueueSpec, mac_volume
from .repo import Repo
from .spec import ladder_exempt
from .values import subst


class Dog(follow.Watchdog):
    """Each step's watchdog: says when the VM waits for its Drive mount (and runs the repo's
    `on_mount_wait` once), and on a Colab host asks whether the session is gone, taking back a
    stale ssh slot when it is not."""

    def __init__(self, c: Ctx, on_mount_wait: str | None) -> None:
        self.c, self.on_mount_wait, self.asked = c, on_mount_wait, False

    def line(self, text: str) -> None:
        if self.asked or WAIT_PHRASE not in text:
            return
        self.asked = True
        session = self.c.colab_session or ""
        say(f"the VM waits for its Drive mount: `colab drivemount -s {session}`")
        if self.on_mount_wait:
            cmd = self.on_mount_wait.replace("{session}", shlex.quote(session))
            processes.runner.run(["bash", "-c", cmd], stdin=subprocess.DEVNULL, check=False)

    def lost(self) -> bool:
        session = self.c.colab_session
        if not session:
            return False  # a persistent host: network loss is waited out
        if not colab.session_exists(session):
            return True
        say(f"reads fail on a live session {session}: taking back a stale ssh slot")
        colab.clear_ssh_slot(session)
        return False


def counts(c: Ctx) -> dict[str, Any]:
    rc, out = c.sh(f"cat {c.remote}/{QUEUE_DIR}/state.json 2>/dev/null", 30)
    try:
        return json.loads(out) if rc == 0 and out.strip() else {}
    except json.JSONDecodeError:
        return {}


class Live:
    """The real hooks: commands.run on the host, the trust file, the Mac's rclone."""

    def __init__(self, repo: Repo, job_file: Path, host: str | None, values: dict[str, str]):
        self.repo, self.job_file, self.host, self.values = repo, job_file, host, values
        self.full = Ctx(repo, job_file, host, values)
        q = QueueSpec.of(self.full.job)
        assert q is not None
        self.q = q
        self.on_mount_wait = (self.full.job.get("queue") or {}).get("on_mount_wait")

    def rungs(self) -> list[str]:
        """The ladder rungs a full run still needs, in order (none past untrusted)."""
        c = self.full
        trust.carry_priors(c.repo.state, c.trust_key, c.prior_keys, trust.spec_digest(c.job_file))
        rec = trust.load(c.repo.state)["keys"].get(c.trust_key, {})
        st = trust.level_of(rec)
        if st.danger:
            return ["burnin"]
        twin = trust.proven_twin(c.repo.state, c.trust_key, trust.spec_digest(c.job_file))
        fresh = twin[0] if twin and not rec.get("runs") else None
        if st.level != "untrusted" or fresh or ladder_exempt(c.job):
            # proven (a script edit of a proven key starts provisional, trust.gate): a smoke only
            # where it never ran
            return ["smoke"] if trust.place_needed(c, fresh) else []
        green = {
            r.get("mode")
            for r in rec.get("runs", [])
            if r.get("exit") == 0 and not r.get("skip_ladder") and r.get("verdict") != "red"
        }
        return [m for m in ("smoke", "burnin") if m not in green]

    def step(self, mode: str) -> Step:
        c = Ctx(self.repo, self.job_file, self.host, self.values, mode=mode)
        try:
            dog = Dog(c, self.on_mount_wait)
            code = commands.run(c, rerun=True, keep_session=True, watchdog=dog)
        except SystemExit as e:  # a refusal (preflight, the trust gate, a host that is not up)
            return Step(mode, int(e.code or 1), why="refused (the error line above says why)")
        if code == follow.SESSION_LOST:
            return Step(mode, code, why="the host was lost")
        got = counts(c) if code != 130 else {}
        return Step(mode, code, got.get("before"), got.get("after"), got.get("items"))

    def mirror(self) -> str | None:
        if not self.q.mirror:
            return None
        vol = mac_volume(self.q.done, self.q, self.full.conf, self.repo.label)
        if isinstance(vol, drive.RcloneVolume):
            vol.run = lambda argv, **kw: processes.runner.run(argv, **kw)
        lines = [mirror_once(vol, self._local(t)) for t in self.q.mirror]
        for line in lines:
            say(f"mirror {line}")
        return "; ".join(lines)

    def _local(self, target: str) -> Path:
        p = Path(target)
        return p if p.is_absolute() else self.repo.root / p

    def stop_session(self) -> None:
        if self.full.colab_session and self.full.conf.is_colab:
            colab.stop_session(self.full.colab_session)

    def sleep(self, seconds: float) -> None:
        time.sleep(seconds)


def _alive(pid: int | None) -> bool:
    if not pid or pid == os.getpid():
        return False
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def run(repo: Repo, job_file: Path, host: str | None, values: dict[str, str]) -> int:
    live = Live(repo, job_file, host, values)
    name = live.full.name
    st = QueueState.load(repo.state, name)
    if _alive(st.pid):
        say(f"queue {name}: a loop already runs it (pid {st.pid}); not starting a second")
        return 1
    if st.phase in ("done", "stopped"):
        say(f"queue {name}: was {st.phase}{f' ({st.stopped})' if st.stopped else ''}; going again")
        st.failures, st.stopped = 0, None
    st.pid = os.getpid()
    st.save(repo.state)
    try:
        return drive_queue(live.q, st, live, repo.state)
    finally:
        st.pid = None
        st.save(repo.state)


def status_text(st: QueueState, q: QueueSpec, level: str) -> str:
    left = "?" if st.left is None else str(st.left)
    done = "?" if st.left is None or st.items is None else str(st.items - st.left)
    lines = [
        f"queue {st.name}: {st.phase}{f' ({st.stopped})' if st.stopped else ''}; "
        f"loop {'running (pid ' + str(st.pid) + ')' if _alive(st.pid) else 'not running'}",
        f"  left {left}, done {done} of {st.items if st.items is not None else '?'}"
        f" (counted on the VM {st.counted_at or 'never'})",
        f"  failures in a row {st.failures} of {q.max_failures}; steps {st.steps}; trust {level}",
    ]
    if st.last:
        lines.append(
            f"  last: {st.last.get('mode')} exit {st.last.get('code')}"
            + (f", {st.last['failure']}" if st.last.get("failure") else "")
            + f" at {st.last.get('at')}"
        )
    if st.mirror:
        lines.append(f"  mirror: {st.mirror}")
    return "\n".join(lines)


def status(repo: Repo, job_file: Path, values: dict[str, str]) -> int:
    """Read from the Mac's state alone: no host, no Drive."""
    raw = subst(json.loads(job_file.read_text()), values)
    q = QueueSpec.of(raw)
    if q is None:
        say(f"{job_file.name} has no `queue`")
        return 2
    key = trust.key_for(repo.root, job_file, values)
    level = trust.level_of(trust.load(repo.state)["keys"].get(key, {})).level
    print(status_text(QueueState.load(repo.state, str(raw["name"])), q, level))
    return 0
