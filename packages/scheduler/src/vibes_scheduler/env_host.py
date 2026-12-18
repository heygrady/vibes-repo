"""Eviction and the host command line of the environment store (`env_store`), staged on the host
as `vibes_env_host.py` beside `vibes_env_store.py` and run with the host's `python3`.

- `name`: the environment's name `<recipe>-<key>` and the host's platform tag.
- `restore` / `save`: the Drive tier; exit 0 done, 1 not done (a miss), 3 no tier (no mount, no
  zstd, which it installs with apt on a root VM such as Colab), each said loudly.
- `open_tier`: a mounted tier (waited for) or the rclone stub.
- `evict-host` / `evict-tier`: the keep rule (newest `keep` per recipe by last use, nothing
  unused past the age, a budget on the tier), never an environment a live run holds.
"""

from __future__ import annotations

import argparse
import fcntl
import importlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path

try:
    from . import env_store as store
except ImportError:  # on the host: a script beside vibes_env_store.py
    store = importlib.import_module("vibes_env_store")

say, DAY, TAR = store.say, store.DAY, store.TAR


class RcloneTier(store.MountTier):
    """A tier on an rclone remote (`remote:path`), for hosts with no Drive mount. A stub of the
    same interface: not used by a host today (RunPod and Vast are off; the 5090 keeps its
    environments and needs no tier)."""

    def __init__(self, spec: str) -> None:
        self.spec = spec.rstrip("/")
        self.folder = Path("/nonexistent")

    def _rc(self, *args: str) -> subprocess.CompletedProcess[bytes]:
        return subprocess.run(["rclone", *args], capture_output=True, check=False)

    def read(self, name: str) -> bytes | None:
        done = self._rc("cat", f"{self.spec}/{name}")
        return done.stdout if done.returncode == 0 else None

    def fetch(self, name: str, dest: Path) -> None:
        if self._rc("copyto", f"{self.spec}/{name}", str(dest)).returncode != 0:
            raise OSError(f"rclone copyto {self.spec}/{name} failed")

    def put(self, src: Path, name: str) -> None:
        tmp = f"{self.spec}/.{name}.tmp-{os.getpid()}"
        if self._rc("copyto", str(src), tmp).returncode != 0:
            raise OSError(f"rclone copyto {tmp} failed")
        if self._rc("moveto", tmp, f"{self.spec}/{name}").returncode != 0:
            raise OSError(f"rclone moveto {self.spec}/{name} failed")

    def names(self) -> list[tuple[str, int, float]]:
        done = self._rc("lsjson", self.spec)
        if done.returncode != 0:
            return []
        rows = json.loads(done.stdout or b"[]")
        return [(r["Name"], int(r.get("Size", 0)), 0.0) for r in rows if not r.get("IsDir")]

    def delete(self, name: str) -> None:
        self._rc("deletefile", f"{self.spec}/{name}")


def ensure_zstd(run: Callable[..., object] = subprocess.run) -> bool:
    """zstd on PATH, installing it with apt when the host is a root Debian/Ubuntu VM (Colab's image
    has none, measured 2026-12-18); said loudly. False when it cannot be had."""
    if shutil.which("zstd"):
        return True
    if shutil.which("apt-get") is None or os.geteuid() != 0:
        return False
    say("no zstd on this host: installing it with apt-get (once per VM)")
    env = {**os.environ, "DEBIAN_FRONTEND": "noninteractive"}
    run(["apt-get", "install", "-y", "-qq", "zstd"], env=env, check=False,
        stdout=subprocess.DEVNULL)  # fmt: skip
    return shutil.which("zstd") is not None


def open_tier(
    spec: str, wait_for: str | None, wait_s: float, sleep: Callable[[float], None] = time.sleep
) -> store.MountTier | None:
    """The tier named by `spec` (`rclone:<remote>:<path>` or a mounted folder). A mount is waited
    for (`wait_for`, at most `wait_s`): None, said loudly, when it never appears."""
    if spec.startswith("rclone:"):
        return RcloneTier(spec.removeprefix("rclone:"))
    gate = Path(wait_for or spec)
    waited = 0.0
    while not gate.is_dir():
        if waited >= wait_s:
            say(f"WARNING: Drive is not mounted at {gate} after {waited:.0f}s: no Drive tier")
            return None
        if waited == 0:
            say(f"waiting up to {wait_s:.0f}s for the Drive mount at {gate}")
        sleep(5)
        waited += 5
    return store.MountTier(spec)


@dataclass(frozen=True)
class Row:
    name: str
    last_used: float
    bytes: int = 0
    in_use: bool = False
    whole: bool = True  # False: a build that never finished (no READY)


def recipe_of(name: str) -> str:
    m = store.NAME.match(name)
    return m["recipe"] if m else name


def evictions(
    rows: Iterable[Row], keep: int, max_age_s: float, now: float, budget: int | None = None
) -> list[tuple[str, str]]:
    """(name, why) for every environment to evict: an unfinished build, any beyond the newest
    `keep` of its recipe by last use, any unused for `max_age_s`; then, past `budget` bytes, the
    least recently used. An environment in use is never evicted."""
    rows = sorted(rows, key=lambda r: -r.last_used)
    out: dict[str, str] = {}
    rank: dict[str, int] = {}
    for r in rows:
        if r.in_use:
            continue
        recipe = recipe_of(r.name)
        if not r.whole:
            out[r.name] = "an unfinished build (no READY)"
            continue
        rank[recipe] = rank.get(recipe, 0) + 1
        idle = now - r.last_used
        if rank[recipe] > keep:
            out[r.name] = f"beyond the newest {keep} of recipe {recipe}"
        elif idle > max_age_s:
            out[r.name] = f"unused for {idle / DAY:.0f} days"
    if budget is not None:
        total = sum(r.bytes for r in rows if r.name not in out)
        for r in reversed(rows):
            if total <= budget:
                break
            if r.name not in out and not r.in_use:
                out[r.name] = f"over the tier budget ({budget / 2**30:.0f} GiB)"
                total -= r.bytes
    return [(r.name, out[r.name]) for r in rows if r.name in out]


def held(lock: Path) -> bool:
    """True when a run or a build holds the environment's lock (shared or exclusive)."""
    if not lock.exists():
        return False
    with lock.open("a") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return True
        fcntl.flock(f, fcntl.LOCK_UN)
    return False


def referenced(runs: Path) -> set[str]:
    """Environment names a run with no DONE names in its job.env (`ENV_DIR=.../<name>`)."""
    names: set[str] = set()
    if not runs.is_dir():
        return names
    for run in runs.iterdir():
        env = run / "job.env"
        if (run / "DONE").exists() or not env.is_file():
            continue
        for m in re.finditer(r"ENV_DIR=['\"]?[^\s'\"]*/([^/\s'\"]+)", env.read_text()):
            names.add(m[1])
    return names


def scan_host(envs: Path, runs: Path) -> list[Row]:
    used = referenced(runs)
    rows = []
    for d in sorted(envs.iterdir()) if envs.is_dir() else []:
        if not d.is_dir() or not store.NAME.match(d.name):
            continue
        stamp = envs / f"{d.name}.last_used"
        ready = d / "READY"
        last = (stamp if stamp.exists() else ready if ready.exists() else d).stat().st_mtime
        in_use = d.name in used or held(envs / f"{d.name}.lock")
        rows.append(Row(d.name, last, 0, in_use, ready.is_file()))
    return rows


def evict_host(envs: Path, runs: Path, keep: int, max_age_s: float, dry_run: bool) -> int:
    rows = scan_host(envs, runs)
    gone = evictions(rows, keep, max_age_s, time.time())
    for name, why in gone:
        lock = envs / f"{name}.lock"
        with lock.open("a") as f:
            try:  # hold it while deleting: a run starting now waits, then rebuilds
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                say(f"not removed: {name}: a run took it")
                continue
            say(f"{'would remove' if dry_run else 'removing'} environment {envs / name}: {why}")
            if not dry_run:
                shutil.rmtree(envs / name, ignore_errors=True)
                (envs / f"{name}.last_used").unlink(missing_ok=True)
        if not dry_run:
            lock.unlink(missing_ok=True)
    kept = sum(1 for r in rows if r.in_use)
    say(f"{len(gone)} environment(s) {'would be ' if dry_run else ''}removed, "
        f"{len(rows) - len(gone)} kept ({kept} in use) under {envs}")  # fmt: skip
    return 0


def scan_tier(tier: store.MountTier) -> tuple[list[Row], list[str]]:
    """The tier's entries (by their `.json`) and stray temporary files a day old."""
    files = {n: (size, mtime) for n, size, mtime in tier.names()}
    rows, strays = [], []
    for n, (_size, mtime) in files.items():
        if n.startswith(".") and ".tmp-" in n and mtime and time.time() - mtime > DAY:
            strays.append(n)
        if not n.endswith(".json"):
            continue
        raw = tier.read(n)
        meta = store.Meta.parse(raw.decode()) if raw else None
        if meta is None:
            continue
        rows.append(Row(meta.name, meta.last_used, files.get(meta.name + TAR, (0, 0))[0]))
    return rows, strays


def evict_tier(
    tier: store.MountTier,
    keep: int,
    max_age_s: float,
    budget_gib: float | None,
    protect: str | None,
    dry_run: bool,
) -> int:
    rows, strays = scan_tier(tier)
    rows = [Row(r.name, r.last_used, r.bytes, r.name == protect) for r in rows]
    budget = int(budget_gib * 2**30) if budget_gib else None
    gone = evictions(rows, keep, max_age_s, time.time(), budget)
    for name, why in gone:
        say(f"{'would remove' if dry_run else 'removing'} {name} from the Drive tier: {why}")
        if not dry_run:
            tier.delete(name + ".json")  # the commit goes first: a half delete reads as absent
            tier.delete(name + TAR)
    for n in strays:
        say(f"{'would remove' if dry_run else 'removing'} a stray temporary {n} from the tier")
        if not dry_run:
            tier.delete(n)
    total = sum(r.bytes for r in rows if r.name not in dict(gone))
    say(f"{len(gone)} tier environment(s) {'would be ' if dry_run else ''}removed, "
        f"{len(rows) - len(gone)} kept ({total / 2**30:.1f} GiB)")  # fmt: skip
    return 0


# --- the host command line ---------------------------------------------------------------------


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="vibes_env_store")
    sub = p.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("name")
    n.add_argument("recipe")
    n.add_argument("digest")
    n.add_argument("run_dir")
    n.add_argument("envs")
    for verb in ("restore", "save", "evict-tier", "evict-host"):
        t = sub.add_parser(verb)
        for flag in ("--tier", "--wait-for", "--envs", "--runs", "--name"):
            t.add_argument(flag)
        t.add_argument("--wait-s", type=float, default=120)
        t.add_argument("--keep", type=int, default=2)
        t.add_argument("--max-age-s", type=float, default=14 * DAY)
        t.add_argument("--budget-gib", type=float)
        t.add_argument("--dry-run", action="store_true")
    a = p.parse_args(argv)
    if a.cmd == "name":
        if not store.RECIPE.match(a.recipe):
            say(f"recipe {a.recipe!r} is not a plain lower-case name")
            return 2
        platform = store.read_platform()
        locks = store.locks_digest(Path(a.run_dir))
        key = store.env_key(a.recipe, a.digest, locks, platform, a.envs)
        print(f"{a.recipe}-{key} {platform}")
        return 0
    if a.cmd == "evict-host":
        return evict_host(Path(a.envs), Path(a.runs), a.keep, a.max_age_s, a.dry_run)
    if a.cmd in ("restore", "save") and not ensure_zstd():
        say("WARNING: no zstd on this host and no root apt to add it: the Drive tier is skipped")
        return 3
    tier = open_tier(a.tier, a.wait_for, a.wait_s)
    if tier is None:
        return 3
    if a.cmd == "evict-tier":
        return evict_tier(tier, a.keep, a.max_age_s, a.budget_gib, a.name, a.dry_run)
    platform = store.read_platform()
    envs = Path(a.envs)
    if a.cmd == "restore":
        return 0 if store.restore(tier, envs, a.name, platform) else 1
    return 0 if store.save(tier, envs, a.name, platform) else 1


if __name__ == "__main__":
    sys.exit(main())
