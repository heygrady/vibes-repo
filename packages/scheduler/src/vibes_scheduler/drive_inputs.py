"""A Drive job's inputs, staged as `vibes_drive_inputs.py` beside `vibes_drive_job.py`
(docs/drive-jobs.md, Start fast). Each is sized before the first byte moves, brought into the
host's shared cache once, and linked at `$DRIVE_IN_<NAME>`: only the files it names (`only`),
and after the job has started when it is marked `later`.

Stdlib only, Python 3.10 or later.
"""

from __future__ import annotations

import fcntl
import hashlib
import importlib
import json
import os
import time
from pathlib import Path
from typing import Any

try:
    drive: Any = importlib.import_module("vibes_drive")  # staged beside this file
    budget: Any = importlib.import_module("vibes_budget")
    packs: Any = importlib.import_module("vibes_drive_pack")
except ImportError:
    drive = importlib.import_module("vibes_store.drive")
    budget = importlib.import_module("vibes_scheduler.budget_host")
    packs = importlib.import_module("vibes_scheduler.drive_pack")

CACHE_DAYS = 7  # a cached input no run has used for this long is removed
CACHE_RECORD = {
    "designation": "cache",
    "owner": "vibes-scheduler",
    "purpose": "job inputs from Drive, shared by this host's runs",
    "rebuild": "the next run that needs one fetches it again",
}
SLOW_START_S = 180  # a first step that waited longer than this for its inputs is told how not to


class Refused(RuntimeError):
    """A Drive job that cannot go on; the message is the whole story."""


def say(text: str) -> None:
    print(f"[drive] {text}", flush=True)


def now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp-{os.getpid()}")
    tmp.write_text(text)
    os.replace(tmp, path)


class Inputs:
    """The input half of `drive_host.Job`, which sets these."""

    env: dict[str, str]
    state: Path
    reads: dict[str, dict[str, Any]]
    mount: str | None
    cache: Path
    root: Any

    def fetch(self) -> None:
        """Each input at `$DRIVE_IN_<NAME>`: a link into the host's shared cache, where a folder
        is named by what Drive lists in it, so runs share one copy and a changed input is new."""
        if not self.reads:
            return
        limits = budget.Limits.of(self.env)
        record = {
            **CACHE_RECORD,
            **({"budget_gib": limits.budget / 2**30} if limits.budget else {}),
        }
        write(self.cache / "asset.json", json.dumps(record, indent=2) + "\n")
        t0 = time.time()
        found = {name: self.locate(name) for name in self.reads}
        self.evict()
        self.reserve(limits, found)
        for name in self.reads:
            Path(self.reads[name]["to"]).unlink(missing_ok=True)  # an earlier try's link
            self.late(name).unlink(missing_ok=True)
        now_reads = [n for n, r in self.reads.items() if not r.get("later")]
        for name in now_reads:
            self.bring(name, *found[name])
        waited = time.time() - t0
        say(f"inputs ready after {waited:.0f} s: the job's own work starts now")
        if waited > SLOW_START_S and len(now_reads) > 1:
            say(f"{waited / 60:.0f} min of that was the machine waiting. An input the first step "
                'does not read can arrive while it works: {"from": ..., "later": true}, then '
                "`dir=$(drive_in NAME)` where it is needed (docs/drive-jobs.md)")  # fmt: skip

    def locate(self, name: str) -> tuple[str, Path, list[Any]]:
        """An input's folder on Drive, its place in the host's cache, and the files it takes."""
        read = self.reads[name]
        src, only = read["from"], read.get("only")
        entries = self.root.ls(src, recursive=True, files_only=True, hashes=not self.mount)
        if not entries:
            raise Refused(f"input {name}: nothing at {src} on Drive")
        if only:
            entries = self.chosen(src, entries, only)
            if not entries:
                raise Refused(f"input {name}: no file at {src} matches {', '.join(only)}")
        listed: list[Any] = sorted([e.path, e.size, e.md5 or e.mtime] for e in entries)
        if only:
            listed.append(sorted(only))
        key = hashlib.sha256(json.dumps(listed).encode()).hexdigest()[:16]
        return src, self.cache / src.replace("/", "__") / key, entries

    def chosen(self, src: str, entries: list[Any], only: list[str]) -> list[Any]:
        """The files `only` names. A pack that holds one comes whole; `fill` then keeps what was
        asked for, so a reader sees the same files whether the folder is packed or loose."""
        wanted = {e.path for e in entries if drive.matches(only, e.path)}
        for e in entries:
            if e.path.rsplit("/", 1)[-1] == packs.INDEX:
                base = e.path[: -len(packs.INDEX)]
                index = packs.read_index(self.root.read_bytes(f"{src}/{e.path}"))
                if index and any(drive.matches(only, base + rel) for rel in index[1]):
                    wanted |= {e.path, base + index[0]}
        return [e for e in entries if e.path in wanted]

    def bring(self, name: str, src: str, held: Path, entries: list[Any]) -> None:
        self.fill(name, src, held, entries)
        local = Path(self.reads[name]["to"])
        local.parent.mkdir(parents=True, exist_ok=True)
        local.symlink_to(held / "files")

    def late(self, name: str) -> Path:
        """Why a `later` input did not come, for `drive_in` (job_lib.py)."""
        return self.state / f"late-{name}.failed"

    def reserve(self, limits: Any, found: dict[str, tuple[str, Path, list[Any]]]) -> None:
        """Every input's size is known and has room before the first is downloaded."""
        sizes = {held: self.unpacked(src, held, entries) for src, held, entries in found.values()}
        links = {held: Path(self.reads[n]["to"]) for n, (_, held, _) in found.items()}
        asked = self.env.get("DRIVE_FETCH_GIB")
        try:
            coming, dropped = budget.make_room(
                self.cache, sizes, limits, int(float(asked) * 2**30) if asked else None,
                (self.state, links),
            )  # fmt: skip
        except budget.TooBig as e:
            raise Refused(str(e)) from e
        for entry, size in dropped:
            say(f"made room: removed {entry.parent.name} ({budget.gib(size)}), least recently used")
        if coming:
            say(f"{budget.gib(coming)} of inputs to download, {len(sizes)} input(s) in all")

    def unpacked(self, src: str, held: Path, entries: list[Any]) -> int:
        """An input's size on disk: a pack counts as the files inside it."""
        sizes = {e.path: e.size for e in entries}
        for e in entries if not (held / "files").is_dir() else ():
            if e.path.rsplit("/", 1)[-1] != packs.INDEX:
                continue
            index = packs.read_index(self.root.read_bytes(f"{src}/{e.path}"))
            base = e.path[: -len(packs.INDEX)]
            if index and base + index[0] in sizes:
                del sizes[base + index[0]], sizes[e.path]
                for rel, (size, _) in index[1].items():
                    sizes.setdefault(base + rel, size)
        return sum(sizes.values())

    def fill(self, name: str, src: str, held: Path, entries: list[Any]) -> None:
        held.mkdir(parents=True, exist_ok=True)
        with (held / "lock").open("w") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)  # two runs that need it: one downloads, one waits
            if (held / "files").is_dir():
                say(f"input {name}: already on this host")
            else:
                t0 = time.time()
                partial = held / "partial"
                partial.mkdir(exist_ok=True)
                only = self.reads[name].get("only")
                wanted = [e.path for e in entries] if only else None
                if note := packs.loose_note(name, [e.size for e in entries]):
                    say(note)
                self.root.copy_out(src, partial, wanted)  # rclone checks md5 as it copies
                for e in entries:
                    got = partial / e.path
                    if not got.is_file() or got.stat().st_size != e.size:
                        raise Refused(f"input {name}: {e.path} did not arrive whole")
                packs.expand(partial, {e.path for e in entries})
                files = [p for p in partial.rglob("*") if p.is_file()]
                if only:
                    keep = {p for p in files if drive.matches(only, str(p.relative_to(partial)))}
                    for extra in set(files) - keep:
                        extra.unlink()  # the rest of a pack
                    files = sorted(keep)
                size = sum(p.stat().st_size for p in files)
                for got in files:
                    got.chmod(got.stat().st_mode & 0o555)  # shared: no run may change it
                partial.rename(held / "files")
                say(f"fetched {name}: {len(files)} files, {size / 1e6:.0f} MB, "
                    f"{time.time() - t0:.0f} s")  # fmt: skip
            (held / "used").write_text(now() + "\n")

    def evict(self) -> None:
        """Cached inputs no run has used for CACHE_DAYS go, never one a live run reads."""
        for used in self.cache.glob("*/*/used"):
            if time.time() - used.stat().st_mtime <= CACHE_DAYS * 86400:
                continue
            if not budget.in_use(used.parent, time.time()):
                budget.drop(used.parent)
                say(f"removed an unused input: {used.parent.parent.name}")
