"""This Mac as a host (kind `local`): what may run on it, where, and how a job on it is ended.

The other hosts are set aside for jobs. This one is somebody's desk, so:
- the run root must be a folder of its own (`root_problem`): everything the scheduler deletes is
  under it, and a folder it did not make is refused;
- a job must fit what is free now, not what the machine has (`launch_problems`);
- stopping ends every process of the job and nothing else (`end_tree`).
"""

from __future__ import annotations

import json
import os
import re
import signal
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import processes

RECORD = "asset.json"  # the storage policy's own record: this one marks a root we made
OWNED = ("runs", "envs", "drive-cache")  # what `clean` and the caches delete from
OWNER = "vibes-scheduler"
FINDER = {".DS_Store"}
SAFE = re.compile(r"/[A-Za-z0-9._/-]+")
RUN_NAME = re.compile(r"[A-Za-z0-9_][A-Za-z0-9._-]*")
RESERVE_GIB = 4.0  # left for the person and their apps
SWAP_GIB = 8.0  # past this the machine is already short of memory
DISK_GIB = 15.0  # always left free
GRACE_S = 60.0  # after TERM: a Drive job files its finished parts


# --- the run root -------------------------------------------------------------------------------


def root_problem(root: Path, repo_root: Path) -> str | None:
    """Why ROOT may not hold runs, or None. Read from the disk; makes nothing."""
    if not SAFE.fullmatch(str(root)) or ".." in root.parts:
        return f"root {str(root)!r} must be a plain path (letters, digits, . _ - and /)"
    real = root.resolve()
    for what, kept in (("the repo", repo_root), ("your home folder", Path.home())):
        if kept.resolve().is_relative_to(real):
            return f"root {root} holds {what}: give jobs a folder of their own (.local/jobs)"
    links = [d for d in OWNED if (root / d).is_symlink()]
    if links:
        return f"root {root}: {', '.join(links)} may not be a link, `clean` deletes there"
    if root.exists() and not _ours(root):
        if any(p.name not in FINDER for p in root.iterdir()):
            return (
                f"root {root} holds files the scheduler did not make, and `clean` deletes under "
                "a root: name a new folder"
            )
    return None


def claim_root(root: Path) -> None:
    """Make the run root and mark it as the scheduler's (`root_problem` has passed it)."""
    for folder, purpose in (
        (root, "jobs run on this machine; `clean` deletes old runs"),
        (root / "shared", "what jobs on this machine share: weights, caches"),
    ):
        if not (folder / RECORD).is_file():
            folder.mkdir(parents=True, exist_ok=True)
            body = {
                "designation": "cache",
                "owner": OWNER,
                "purpose": purpose,
                "rebuild": "the next run fetches what it needs",
                "budget": "20 GiB",
            }
            (folder / RECORD).write_text(json.dumps(body, indent=2) + "\n")


def _ours(root: Path) -> bool:
    try:
        return json.loads((root / RECORD).read_text()).get("owner") == OWNER
    except (OSError, ValueError, AttributeError):
        return False


def job_problem(job: dict[str, Any], root: str) -> str | None:
    """Why the job's own paths may not be used here, or None: every folder the scheduler writes,
    moves or deletes for it is under the run root."""
    if not RUN_NAME.fullmatch(str(job["name"])):
        return f"the job's name {job['name']!r} is not a plain folder name"
    dests = [("uploads dest", up.get("dest")) for up in job.get("uploads") or []]
    for what, path in [*dests, ("outputs_dir", job.get("outputs_dir"))]:
        if path is None:
            continue
        if not os.path.normpath(str(path)).startswith(root.rstrip("/") + "/"):
            return f"{what} {path} is outside {root} (write it as /workspace/job/...)"
    return None


def inside(path: str, root: str) -> bool:
    """PATH is inside ROOT with the links on the way to it followed."""
    return Path(path).parent.resolve().is_relative_to(Path(root).resolve())


# --- what is free -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Free:
    memory_gib: float
    swap_used_gib: float
    disk_gib: float


def parse_free(sysctl: str, disk_bytes: int) -> Free | None:
    """`sysctl -n hw.memsize kern.memorystatus_level vm.swapusage`: the level is the share of
    memory, in percent, that macOS itself counts as available."""
    lines = sysctl.splitlines()
    swap = re.search(r"used = ([\d.]+)M", sysctl)
    if len(lines) < 3 or not lines[0].isdigit() or not lines[1].isdigit() or not swap:
        return None
    memory = int(lines[0]) * int(lines[1]) / 100 / 2**30
    return Free(memory, float(swap[1]) / 1024, disk_bytes / 2**30)


def read_free(root: Path) -> Free | None:
    here = next(p for p in (root, *root.parents) if p.exists())
    disk = os.statvfs(here)
    argv = ["sysctl", "-n", "hw.memsize", "kern.memorystatus_level", "vm.swapusage"]
    try:
        out = processes.runner.run(argv, capture_output=True, text=True, check=False)
    except FileNotFoundError:
        return None
    return parse_free(out.stdout or "", disk.f_bavail * disk.f_frsize)


def disk_bytes(folder: Path) -> int:
    """What FOLDER takes on the disk, its links not followed."""
    return sum(
        os.lstat(os.path.join(at, name)).st_blocks * 512
        for at, _, names in os.walk(folder)
        for name in names
    )


def already_here(job: dict[str, Any], root: Path, cache: Path) -> float:
    """GiB of this job's environment and Drive inputs that an earlier run left here: its
    `plan.disk_gib` counts them, and they take no more disk now."""
    recipe = str((job.get("environment") or {}).get("recipe") or "")
    built = [p.parent for p in root.glob(f"envs/{recipe}-*/READY")] if recipe else []
    reads = ((job.get("drive") or {}).get("reads") or {}).values()
    names = [str(r.get("from") if isinstance(r, dict) else r).strip("/") for r in reads]
    inputs = [p.parent for n in names for p in cache.glob(f"{n.replace('/', '__')}/*/used")]
    newest = sorted(built, key=lambda p: p.stat().st_mtime)[-1:]
    return sum(disk_bytes(p) for p in {*newest, *inputs}) / 2**30


def launch_problems(
    job: dict[str, Any], free: Free | None, raw: dict[str, Any], here_gib: float = 0
) -> list[str]:
    """Every reason not to start this job here now. RAW is the host entry: `reserve_gib` changes
    the memory left alone, `min_free_gib` can only raise the disk floor. HERE_GIB of the planned
    disk is taken already (`already_here`)."""
    if free is None:
        return ["cannot read this machine's free memory (a `local` host is a Mac)"]
    plan, want = job.get("plan") or {}, job.get("host") or {}
    peak, disk = plan.get("memory_gib"), float(plan.get("disk_gib") or 0)
    out = []
    if not isinstance(peak, int | float):
        out.append("the job states no plan.memory_gib: say its peak, or measure it first")
    else:
        shared = want.get("gpu") == "any" or want.get("tier") == "gpu"  # one memory for both here
        gpu = want.get("gpu_gib") if shared else 0
        need = float(peak) + float(gpu or 0)
        reserve = float(raw.get("reserve_gib", RESERVE_GIB))
        if need > free.memory_gib - reserve:
            out.append(
                f"the job plans {need:g} GiB of memory; {free.memory_gib:.1f} GiB is free and "
                f"{reserve:g} of it stays free"
            )
    if free.swap_used_gib > SWAP_GIB:
        out.append(f"{free.swap_used_gib:.1f} GiB of swap is in use (over {SWAP_GIB:g})")
    floor = max(DISK_GIB, float(raw.get("min_free_gib") or 0))
    if free.disk_gib - max(disk - here_gib, 0) < floor:
        here = f" ({here_gib:.1f} of it is here already)" if here_gib >= 0.05 else ""
        out.append(
            f"{free.disk_gib:.0f} GiB of disk is free and the job plans {disk:g}{here}; "
            f"{floor:g} must stay free"
        )
    return out


# --- ending a job -------------------------------------------------------------------------------


@dataclass(frozen=True)
class Proc:
    pid: int
    ppid: int
    started: str

    @property
    def key(self) -> tuple[int, str]:
        """Who it is: a pid is reused, a pid with its start time is not."""
        return self.pid, self.started


def parse_ps(text: str) -> list[Proc]:
    """`ps -axo pid=,ppid=,lstart=`."""
    rows = [line.split(None, 2) for line in text.splitlines()]
    return [Proc(int(r[0]), int(r[1]), " ".join(r[2].split())) for r in rows if len(r) == 3]


def list_processes() -> list[Proc]:
    argv = ["ps", "-axo", "pid=,ppid=,lstart="]
    env = {"PATH": "/usr/bin:/bin", "LC_ALL": "C", "TZ": "UTC"}
    out = processes.runner.run(argv, capture_output=True, text=True, check=True, env=env)
    return parse_ps(out.stdout)


def session_of(pid: int) -> int | None:
    try:
        return os.getsid(pid)
    except OSError:
        return None  # gone, or not ours


def tree(
    leader: int,
    procs: Iterable[Proc],
    known: set[tuple[int, str]],
    sid: Callable[[int], int | None],
) -> set[Proc]:
    """Every live process of the job: the leader's session (a child whose parent died stays in
    it), and the descendants of any of them (a child that made a session of its own). KNOWN are
    the keys of members seen before."""
    rows = list(procs)
    found = {p for p in rows if p.key in known or sid(p.pid) == leader}
    while True:
        pids = {p.pid for p in found}
        more = {p for p in rows if p.ppid in pids and p not in found}
        if not more:
            return found
        found |= more


def end_tree(
    leader: int,
    grace_s: float = GRACE_S,
    *,
    procs: Callable[[], list[Proc]] = list_processes,
    sid: Callable[[int], int | None] = session_of,
    kill: Callable[[int, int], None] = os.kill,
    sleep: Callable[[float], None] = time.sleep,
) -> tuple[int, int]:
    """TERM to every process of the job, GRACE_S for it to end, then KILL to what is left.
    Returns (signalled, still alive after the KILL)."""

    def signal_all(them: set[Proc], what: int) -> None:
        for p in them:
            try:
                kill(p.pid, what)
            except ProcessLookupError:
                continue

    live = tree(leader, procs(), set(), sid)
    seen = {p.key for p in live}
    signal_all(live, signal.SIGTERM)
    waited = 0.0
    while live and waited < grace_s:
        sleep(0.5)
        waited += 0.5
        live = tree(leader, procs(), seen, sid)
        seen |= {p.key for p in live}
    for _ in range(10):  # a process may start another between the listing and the signal
        if not live:
            break
        signal_all(live, signal.SIGKILL)
        sleep(0.2)
        live = tree(leader, procs(), seen, sid)
        seen |= {p.key for p in live}
    return len(seen), len(live)


# --- uploads ------------------------------------------------------------------------------------


def clone(src: Path, dest: Path) -> None:
    """Copy one file as an APFS clone (no extra disk until one side changes); across disks `cp`
    makes a plain copy."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.unlink(missing_ok=True)
    processes.runner.run(["/bin/cp", "-c", "-p", str(src), str(dest)], check=True)


def same_disk(a: Path, b: Path) -> bool:
    return os.stat(a).st_dev == os.stat(b).st_dev
