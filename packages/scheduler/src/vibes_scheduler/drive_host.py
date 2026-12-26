"""A Drive job's host side, staged as `vibes_drive_job.py` in the run folder (docs/drive-jobs.md).

    python3 vibes_drive_job.py begin    wait for a mount, list what this run filed, fetch inputs
    python3 vibes_drive_job.py later    beside the job: fetch the inputs marked `later`
    python3 vibes_drive_job.py watch    until the STOP file: file finished parts, write status.json
    python3 vibes_drive_job.py end RC   file what is left, check it, write RECEIPT.json last

The Mac takes no part: everything here runs on the machine that does the work. A part is a folder
under `outputs_dir` holding the job's marker (`DONE`). Its files go to Drive first and are
compared there (md5 through rclone, size on a mount), then the marker, so a marker on Drive means
a whole part. With `DRIVE_PACK`, a part of many small files goes as one archive and its index
(`drive_pack.py`), and `fill` opens such a folder again. `RECEIPT.json` is written only when the
job succeeded and every part is on Drive.

The environment is `drive_spec.env_for`'s. Stdlib only, Python 3.10 or later.
"""

from __future__ import annotations

import fnmatch
import importlib
import json
import os
import shutil
import signal
import sys
import time
from pathlib import Path
from typing import Any

try:
    inputs: Any = importlib.import_module("vibes_drive_inputs")  # staged beside this file
except ImportError:
    inputs = importlib.import_module("vibes_scheduler.drive_inputs")
drive, packs = inputs.drive, inputs.packs
Refused, say, now, _write = inputs.Refused, inputs.say, inputs.now, inputs.write

RECEIPT, STATUS, DONE_LIST, SKIP, STOP = "RECEIPT.json", "status.json", "done.txt", "SKIP", "STOP"
LOOSE = "_run"  # plain files at the top of outputs_dir, on Drive
NOT_CONNECTED, NOT_FILED = 3, 4  # exit codes
STATUS_S, SHIP_S = 300, 60
NOTHING_TO_RUN = "[plan] nothing to run"  # watch.PLAN_SENTINEL


class Job(inputs.Inputs):  # type: ignore[misc]
    def __init__(self, env: dict[str, str]) -> None:
        self.env = env
        self.name = env["DRIVE_JOB_NAME"]
        self.state = Path(env["DRIVE_STATE"])  # on the machine
        self.out = Path(env["DRIVE_OUTPUTS"])
        self.marker = env["DRIVE_MARKER"]
        self.skip_dirs = set(env.get("DRIVE_NOT_OUTPUTS", "").split())
        self.reads: dict[str, dict[str, Any]] = json.loads(env["DRIVE_READS"])
        self.mount = env.get("DRIVE_MOUNT")
        self.cache = Path(env["DRIVE_CACHE"])  # inputs shared by this host's runs
        self.root = drive.from_spec(env["DRIVE_ROOT"])  # the repo's folder on Drive
        self.dest = self.root.child(env["DRIVE_DEST"])  # this run's own folder
        self.pack = bool(env.get("DRIVE_PACK"))
        self.filed: dict[str, dict[str, int]] = {}  # parts on Drive that this process checked

    # -- what is where

    def on_drive(self) -> list[str]:
        """The parts this run already filed: folders whose marker is on Drive."""
        if not self.dest.exists():
            return []
        found = self.dest.ls(recursive=True, files_only=True)
        suffix = "/" + self.marker
        return sorted(e.path[: -len(suffix)] for e in found if e.path.endswith(suffix))

    def sizes(self, parts: list[str]) -> dict[str, dict[str, int]]:
        """Files and bytes of each part as Drive lists them, for the receipt. A packed part
        counts what is inside its archive and says `packed`."""
        found = self.dest.ls(recursive=True, files_only=True)
        out = {}
        for p in parts:
            held = {e.path[len(p) + 1 :]: e.size for e in found if e.path.startswith(p + "/")}
            packed: dict[str, int] = {}
            if packs.INDEX in held:
                index = packs.read_index(self.dest.read_bytes(f"{p}/{packs.INDEX}"))
                if index and index[0] in held:
                    del held[packs.INDEX], held[index[0]]
                    held.update({rel: size for rel, (size, _) in index[1].items()})
                    packed = {"packed": True}
            out[p] = {"files": len(held), "bytes": sum(held.values()), **packed}
        return out

    def finished(self) -> list[str]:
        """Local parts with a marker that does not hold a failing exit code. A marker inside
        another part belongs to that part."""
        parts: list[str] = []
        for found in sorted(self.out.rglob(self.marker), key=lambda p: len(p.parts)):
            part = found.parent.relative_to(self.out).as_posix()
            if part == "." or part.split("/")[0] in self.skip_dirs:
                continue
            if any(part.startswith(p + "/") for p in parts):
                continue
            first = (found.read_text(errors="replace").split() or ["0"])[0]
            if first.isdigit() and int(first) != 0:
                continue
            parts.append(part)
        return sorted(parts)

    def unfinished(self, parts: list[str]) -> list[str]:
        """Local files that no finished part holds (loose top-level files aside)."""
        left = []
        for p in self.out.rglob("*") if self.out.is_dir() else ():
            rel = p.relative_to(self.out).as_posix()
            if not p.is_file() or "/" not in rel or rel.split("/")[0] in self.skip_dirs:
                continue
            if not any(rel.startswith(part + "/") for part in parts):
                left.append(rel)
        return sorted(left)

    # -- moving

    def check(self, local: Path, rel: str) -> dict[str, int]:
        """Every file under `local` is at `rel` on Drive once, whole. Raises when not."""
        mine = {p.relative_to(local).as_posix(): p for p in local.rglob("*") if p.is_file()}
        entries = self.dest.ls(rel, recursive=True, files_only=True, hashes=not self.mount)
        names = [e.path for e in entries]
        twice = sorted({n for n in names if names.count(n) > 1})
        if twice:
            raise Refused(f"{rel}: Drive holds two files named {twice[0]}")
        theirs = {e.path: e for e in entries}
        for name, path in mine.items():
            if name == self.marker:
                continue
            e = theirs.get(name)
            if e is None or e.size != path.stat().st_size:
                raise Refused(f"{rel}/{name} is missing or short on Drive")
            if not self.mount and e.md5 != drive._md5(path):
                raise Refused(f"{rel}/{name} differs from the local file on Drive (md5)")
        return {"files": len(mine), "bytes": sum(p.stat().st_size for p in mine.values())}

    def drop_weights(self, local: Path) -> None:
        """A trial's model weights are thrown away, not filed (`pull.WEIGHTS`, `Ctx`'s rule)."""
        names = self.env.get("DRIVE_DROP", "").split()
        for p in local.rglob("*") if names else ():
            if p.is_symlink() or not p.is_file() or p.stat().st_size <= 2**20:
                continue
            if any(fnmatch.fnmatch(p.name, n) for n in names):
                p.unlink()
                say(f"trial: dropped {p.relative_to(self.out)}")

    def file_part(self, part: str) -> None:
        """One part to Drive: its files (or their pack), the check, then its marker."""
        local = self.out / part
        self.drop_weights(local)
        files = {p.relative_to(local).as_posix(): p for p in local.rglob("*") if p.is_file()}
        files.pop(self.marker, None)
        staged = self.state / "sending"
        shutil.rmtree(staged, ignore_errors=True)
        staged.mkdir(parents=True)
        try:
            made = None
            if self.pack and packs.wanted(files):
                try:
                    made = packs.pack(local, files, staged)
                except (packs.BadPack, OSError) as e:
                    say(f"{part}: not packed, filing {len(files)} loose files: {e}")
                    shutil.rmtree(staged, ignore_errors=True)
                    staged.mkdir(parents=True)
            elif not self.pack and (text := packs.warning(part, len(files))):
                say(text)
            self.clear(part, files, made[0].name if made else None)
            if made:
                for path in made:  # the archive, then its index
                    self.dest.copy_in(path, f"{part}/{path.name}")
                self.check(staged, part)
                size = sum(p.stat().st_size for p in [*files.values(), local / self.marker])
                self.filed[part] = {"files": len(files) + 1, "bytes": size, "packed": True}
            else:
                for rel, p in files.items():  # links, so the marker can stay behind
                    (staged / rel).parent.mkdir(parents=True, exist_ok=True)
                    try:
                        os.link(p, staged / rel)
                    except OSError:
                        shutil.copyfile(p, staged / rel)
                if files:
                    self.dest.copy_in(staged, part)
                self.filed[part] = self.check(local, part)
        finally:
            shutil.rmtree(staged, ignore_errors=True)
        self.dest.copy_in(local / self.marker, f"{part}/{self.marker}")
        form = f"{len(files)} files packed, " if made else ""
        say(f"filed {part} ({form}{self.filed[part]['bytes'] / 1e6:.1f} MB)")

    def clear(self, part: str, files: dict[str, Path], archive: str | None) -> None:
        """What an earlier, unfinished try of this part left on Drive (to its trash): never two
        packs, never a pack beside loose files."""
        if not self.dest.exists(part):
            return
        there = [e.path for e in self.dest.ls(part, recursive=True, files_only=True)]
        if archive:
            stale = [n for n in there if n not in (archive, packs.INDEX)]
        else:
            stale = [n for n in there if n.startswith("_pack") and n not in files]
        if not stale:
            return
        say(f"{part}: removing {len(stale)} file(s) an earlier try left on Drive")
        volume: Any = self.dest.child(part)
        if self.mount or len(stale) < 3:
            for name in stale:
                volume.delete(name)
            return
        names = self.state / "stale.txt"  # one call, not one per file
        _write(names, "".join(f"{n}\n" for n in stale))
        volume._ok(volume._rc("delete", "--files-from-raw", str(names), volume.root), "delete")

    def file_finished(self, already: set[str]) -> None:
        for part in self.finished():
            if part not in already and part not in self.filed:
                self.file_part(part)

    def expire_trials(self) -> None:
        """Earlier trials of this job on Drive whose lease has ended (they go to Drive's trash).
        Only folders this scheduler leased as scratch. Never fatal."""
        base = self.env["DRIVE_DEST"].rsplit("/", 1)[0]
        try:
            for e in self.root.ls(base) if self.root.exists(base) else []:
                record = f"{base}/{e.path}/asset.json"
                if not e.is_dir or not self.root.exists(record):
                    continue
                asset = self.root.read_json(record)
                lease = asset.get("lease") or {}
                if asset.get("designation") != "scratch" or lease.get("who") != "vibes-scheduler":
                    continue
                if str(lease.get("until") or "9999") >= now()[:10]:
                    continue
                for f in self.root.ls(f"{base}/{e.path}", recursive=True, files_only=True):
                    if f.path != "asset.json":
                        self.root.delete(f"{base}/{e.path}/{f.path}")
                self.root.delete(record)  # last: a half-done clean-up is found again
                say(f"removed an expired trial: {base}/{e.path}")
        except Exception as e:
            say(f"expired trials not removed: {type(e).__name__}: {e}")

    # -- telling

    def status(self, state: str, note: str = "") -> None:
        """`status.json` in the run's folder on Drive: how it goes, with no ssh. Never fatal."""
        log = self.state.parent / "run.log"
        tail = log.read_text(errors="replace").splitlines()[-3:] if log.is_file() else []
        body = {
            "job": self.name, "host": self.env.get("DRIVE_HOST", ""), "state": state,
            "at": now(), "filed": sorted(self.filed), "note": note,
            "log": [line[-300:] for line in tail],
        }  # fmt: skip
        _write(self.state / STATUS, json.dumps(body, indent=2) + "\n")
        try:
            self.dest.write_json(STATUS, body)
        except Exception as e:
            say(f"status not written: {type(e).__name__}: {e}")


def begin(job: Job) -> int:
    job.state.mkdir(parents=True, exist_ok=True)
    for name in (SKIP, STOP, RECEIPT):
        (job.state / name).unlink(missing_ok=True)
    if job.mount and not drive.wait_for_mount(
        job.mount, float(job.env.get("DRIVE_MOUNT_WAIT_S") or 3600), say=say
    ):
        return NOT_CONNECTED
    # an unreachable Drive must never read as `nothing filed yet`
    if not job.root.ls():
        raise Refused(f"{job.env['DRIVE_ROOT']} is empty or missing on Drive")
    if job.dest.exists(RECEIPT):
        (job.state / RECEIPT).write_bytes(job.dest.read_bytes(RECEIPT))
        (job.state / SKIP).write_text("")
        say(
            f"{job.name} is already complete at {job.env['DRIVE_DEST']}; a new run needs a new name"
        )
        return 0
    done = job.on_drive()
    _write(job.state / DONE_LIST, "".join(f"{p}\n" for p in done))
    if done:
        say(f"{len(done)} part(s) of this run are already on Drive")
    job.status("fetching")
    if job.env.get("DRIVE_LEASE"):  # a smoke or burn-in: scratch with an end date
        job.expire_trials()
        job.dest.write_json("asset.json", json.loads(job.env["DRIVE_LEASE"]))
    job.fetch()
    job.status("running")
    return 0


def later(job: Job) -> int:
    """The inputs marked `later`, one after another, while the job's first step works. A failure is
    told to the step that asks for the input, so a job that never does is not harmed."""
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))  # ends a copy under way with it
    for name in [n for n, r in job.reads.items() if r.get("later")]:
        try:
            job.bring(name, *job.locate(name))
        except Exception as e:
            say(f"input {name} did not come: {type(e).__name__}: {e}")
            _write(job.late(name), f"{e}\n")
    return 0


def watch(job: Job) -> int:
    already, last_ship, last_status = set(job.on_drive()), 0.0, time.time()
    while not (job.state / STOP).exists():
        if time.time() - last_ship >= SHIP_S:
            try:
                job.file_finished(already)
            except Exception as e:  # `end` files it again and is the one that fails
                say(f"will retry: {type(e).__name__}: {e}")
            last_ship = time.time()
        if time.time() - last_status >= STATUS_S:
            job.status("running")
            last_status = time.time()
        time.sleep(1)
    return 0


def end(job: Job, rc: int) -> int:
    earlier = job.on_drive()
    job.file_finished(set(earlier))
    parts = sorted({*earlier, *job.filed})
    for p in sorted(job.out.iterdir()) if job.out.is_dir() else ():
        if p.is_file():
            job.dest.copy_in(p, f"{LOOSE}/{p.name}")
    if rc != 0:
        job.status("failed", f"the job exited {rc}")
        return rc
    left = job.unfinished(job.finished())
    if left:
        raise Refused(f"{len(left)} output file(s) sit in no finished part (e.g. {left[0]})")
    plan = Path(job.env.get("DRIVE_PLAN") or job.out / "plan/plan.txt")
    if not parts and plan.is_file() and NOTHING_TO_RUN in plan.read_text().splitlines():
        job.status("done", "the plan found nothing to run")
        return 0
    if not parts:
        raise Refused(f"the job succeeded but no folder in its outputs holds {job.marker}")
    receipt = {
        "job": job.name, "host": job.env.get("DRIVE_HOST", ""), "finished": now(),
        "code_version": job.env.get("DRIVE_CODE_VERSION", ""),
        "inputs": {n: r["from"] for n, r in job.reads.items()},
        "parts": job.sizes(parts),
    }  # fmt: skip
    job.status("done")
    job.dest.write_json(RECEIPT, receipt)
    if job.dest.read_json(RECEIPT) != receipt:
        raise Refused("the receipt did not read back from Drive")
    _write(job.state / RECEIPT, json.dumps(receipt, indent=2) + "\n")
    # retention may now remove the run folder: nothing here is the only copy
    _write(job.state.parent / "OUTPUTS", f"elsewhere: on Drive, {job.env['DRIVE_DEST']}\n")
    say(f"{job.name} is complete on Drive: {job.env['DRIVE_DEST']}")
    return 0


def main(argv: list[str]) -> int:
    if argv not in (["begin"], ["later"], ["watch"]) and not (len(argv) == 2 and argv[0] == "end"):
        print(__doc__, file=sys.stderr)
        return 2
    os.environ.setdefault("RCLONE_TRANSFERS", "4")
    os.environ.setdefault("RCLONE_MULTI_THREAD_STREAMS", "8")
    job = Job(dict(os.environ))
    try:
        if argv[0] == "end":
            return end(job, int(argv[1]))
        return {"begin": begin, "later": later, "watch": watch}[argv[0]](job)
    except (Refused, packs.BadPack, OSError) as e:
        say(f"FAILED: {e}")
        if argv[0] != "watch":
            job.status("failed", str(e))
        return NOT_FILED


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
