"""What the fetch cache's commands share (docs/cache.md): the repo's declaration, how a repo path
maps to a Drive path and a local one, the Drive calls, the state file and the locks."""

from __future__ import annotations

import contextlib
import fcntl
import fnmatch
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import uuid
from collections.abc import Callable, Generator, Iterator
from pathlib import Path
from typing import Any

from vibes_store.cache_tar import run_tar
from vibes_store.drive import RcloneVolume, Run, _join, _md5
from vibes_store.errors import StoreError
from vibes_store.homes import FILE, Homes

ARCHIVE = ".archive"
LOCAL = ".local"
STATE = ".vibes-cache"  # in the cache folder: state.json, the locks, work/
PACK_INDEX = "_pack.json"
FILING = "_filing"  # on Drive while a folder is being filed: a fetch refuses it
RECORD_META = "asset.json"  # at a filed folder's top: about the folder, never compared
IGNORED = {".DS_Store"}
NOT_FOUND = {3, 4}  # rclone's exit codes for a missing folder and file
GIB = 2**30
# Game ROMs: never filed, whatever a repo lists. A ROM inside an archive is not seen.
ROMS = tuple(
    f"*.{ext}"
    for ext in (
        "nes unf unif fds sfc smc gb gbc gba nds n64 z64 v64 gen smd sms gg pce a26 a78 rom".split()
    )
)

Files = dict[str, tuple[int, str]]  # relative path ("" is the unit itself) -> (size, md5)


class CacheError(StoreError):
    """A fetch, file or evict that must not go on; the message says why and what to do."""


class CacheBusy(CacheError):
    """Another command is working on this folder, or on one above or below it."""


def within(key: str, folder: str) -> bool:
    return key == folder or key.startswith(f"{folder}/")


def ancestors(key: str) -> list[str]:
    """The folders above `key`, nearest first."""
    parts = key.split("/")
    return ["/".join(parts[:i]) for i in range(len(parts) - 1, 0, -1)]


def join(folder: str, rel: str) -> str:
    return f"{folder}/{rel}" if folder and rel else folder or rel


def matches(key: str, patterns: tuple[str, ...]) -> bool:
    """A pattern hits a file's name, a folder's name or a leading path of `key`, without case."""
    parts = key.lower().split("/")
    tried = [*parts, *("/".join(parts[:i]) for i in range(2, len(parts) + 1))]
    return any(fnmatch.fnmatchcase(t, p.lower()) for p in patterns for t in tried)


def at(base: Path, rel: str) -> Path:
    return base / rel if rel else base


def walk_files(root: Path) -> Iterator[tuple[str, Path]]:
    """Every file under `root` as (relative path, path); a symlink inside is refused."""
    if root.is_file():
        yield "", root
        return
    for folder, dirs, files in os.walk(root):
        for name in sorted(dirs + files):
            path = Path(folder) / name
            if path.is_symlink():
                raise CacheError(f"{path} is a symlink: Drive cannot hold it")
            if name in files and name not in IGNORED:
                yield path.relative_to(root).as_posix(), path


def hash_tree(root: Path) -> Files:
    return {rel: (p.stat().st_size, _md5(p)) for rel, p in walk_files(root)}


def open_files() -> str:
    """Every path this user's processes hold open, one per line (`lsof -Fn`)."""
    done = subprocess.run(
        ["lsof", "-w", "-n", "-P", "-u", str(os.getuid()), "-Fn"], capture_output=True, check=False
    )
    return done.stdout.decode(errors="replace")


class Cache:
    """One repo's fetch cache, as declared in `storage/homes.json` under `cache`."""

    def __init__(
        self,
        repo: Path | None = None,
        *,
        run: Run | None = None,
        now: Callable[[], float] = time.time,
        opened: Callable[[], str] = open_files,
        say: Callable[[str], None] | None = None,
        tar: Callable[..., None] | None = None,
    ) -> None:
        homes = Homes.load(repo)
        if homes.cache is None:
            raise CacheError(f'{homes.repo / FILE} declares no "cache" (vibes-store docs/cache.md)')
        self.repo = homes.repo.resolve()
        self.spec = homes.cache
        self.dir = self.repo / self.spec.dir
        self.state_dir = self.dir / STATE
        self.drive = RcloneVolume(self.spec.drive, run=run)
        self.now = now
        self.tar = tar or run_tar
        self.opened = opened
        self.say = say or (lambda text: print(text, file=sys.stderr, flush=True))

    # Paths. A key is the path on Drive under the repo's folder: `.archive/<key>`, or a
    # `.local/...` path, which is the key whole.

    def key(self, path: str | Path) -> str:
        p = Path(path).expanduser()
        if not p.is_absolute():
            p = (self.repo if p.parts[:1] in ((ARCHIVE,), (LOCAL,)) else Path.cwd()) / p
        p = Path(os.path.normpath(p))
        if not p.is_relative_to(self.repo):
            p = p.parent.resolve() / p.name  # a repo reached through a linked folder
        for base in (self.dir, self.repo / ARCHIVE):
            if p != base and p.is_relative_to(base):
                return p.relative_to(base).as_posix()
        if p.is_relative_to(self.repo / LOCAL) and p not in (self.repo / LOCAL, self.dir):
            return p.relative_to(self.repo).as_posix()
        raise CacheError(f"{path}: not a path inside {ARCHIVE}/ or {LOCAL}/ of {self.repo}")

    def local(self, key: str) -> Path:
        """Where the fetched copy of `key` is."""
        return self.repo / key if within(key, LOCAL) else self.dir / key

    def excluded(self, key: str) -> bool:
        """Never for Drive: a ROM, or a path the repo lists (`cache.exclude`)."""
        return matches(key, ROMS + self.spec.exclude)

    def seen(self, key: str) -> Path:
        """The path a reader opens: `.archive/<key>`, or `key` itself."""
        return self.repo / key if within(key, LOCAL) else self.repo / ARCHIVE / key

    def shown(self, key: str) -> str:
        return key if within(key, LOCAL) else f"{ARCHIVE}/{key}"

    def on_drive(self, key: str) -> str:
        """The path of `key` under the repo's Drive folder: itself, or where `elsewhere` says."""
        for base, there in self.spec.elsewhere:
            if within(key, base):
                return there + key[len(base) :]
        return key

    def spec_of(self, key: str) -> str:
        return _join(self.drive.root, self.on_drive(key))

    # Drive

    def rclone(self, *args: str) -> bytes:
        return self.drive._ok(self.drive._rc(*args), f"{args[0]} {args[-1]}")

    def stat(self, key: str) -> dict[str, Any] | None:
        """What is at `key` on Drive; None only when Drive says nothing is."""
        done = self.drive._rc("lsjson", "--stat", "--hash", "--hash-type", "md5", self.spec_of(key))
        if done.returncode in NOT_FOUND:
            return None
        out = self.drive._ok(done, f"lsjson --stat {self.spec_of(key)}")
        found: dict[str, Any] | None = json.loads(out or b"null")
        return found

    def md5_on_drive(self, key: str) -> str | None:
        return ((self.stat(key) or {}).get("Hashes") or {}).get("md5")

    def read(self, key: str) -> bytes:
        return self.drive.read_bytes(self.on_drive(key))

    def listing(self, key: str) -> Files:
        """The files under the folder `key` on Drive; two with one name is an error."""
        out: Files = {}
        for e in self.drive.ls(self.on_drive(key), recursive=True, files_only=True, hashes=True):
            if e.path in out:
                raise CacheError(f"two files named {e.path} in {self.spec_of(key)}: fix on Drive")
            if e.md5:  # a Google Doc has none and is not data
                out[e.path] = (e.size, e.md5)
        return out

    # State: {"entries": {key: entry}, "partial": [keys of folders that are not whole],
    # "differs": {key: [size, mtime_ns] of an unfiled file that Drive holds differently}}

    def load(self) -> dict[str, Any]:
        try:
            state = json.loads((self.state_dir / "state.json").read_text())
        except FileNotFoundError:
            state = {}
        return {
            "entries": state.get("entries", {}),
            "partial": state.get("partial", []),
            "differs": state.get("differs", {}),
        }

    def save(self, state: dict[str, Any]) -> None:
        tmp = self.state_dir / f"state.json.{os.getpid()}"
        tmp.write_text(json.dumps(state))
        os.replace(tmp, self.state_dir / "state.json")

    def prepare(self) -> None:
        self.state_dir.mkdir(parents=True, exist_ok=True)
        meta = self.dir / RECORD_META
        if not meta.exists():
            record = {
                "designation": "cache",
                "owner": "vibes-store",
                "purpose": "copies fetched from the Drive record; .archive readers read them here",
                "rebuild": "uv run python -m vibes_store.cache fetch <path>",
                "budget": f"{self.spec.budget_gib:g} GiB",
            }
            meta.write_text(json.dumps(record, indent=2) + "\n")

    @contextlib.contextmanager
    def state(self) -> Generator[dict[str, Any]]:
        """The state, to change: read, yielded and saved with no other command between. Only for
        moments: never a call to Drive in here."""
        self.prepare()
        with (self.state_dir / "lock").open("a") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            state = self.load()
            yield state
            self.save(state)

    @contextlib.contextmanager
    def unit(self, key: str, *, wait: bool = True) -> Generator[bool]:
        """Hold the folder or file `key` while it is fetched, filed or evicted. Work on anything
        above or below it waits; work beside it does not. Yields whether this had to wait;
        `wait=False` raises `CacheBusy` instead."""
        self.prepare()
        (self.state_dir / "locks").mkdir(exist_ok=True)
        # A shared lock on each folder above, an exclusive one on `key`. The locks are a fixed set
        # of files, taken in one order, so two commands never hold what the other waits for.
        slots = dict.fromkeys((_slot(a) for a in ancestors(key)), fcntl.LOCK_SH)
        slots[_slot(key)] = fcntl.LOCK_EX
        waited = False
        with contextlib.ExitStack() as held:
            for slot in sorted(slots):
                handle = held.enter_context((self.state_dir / "locks" / slot).open("a"))
                try:
                    fcntl.flock(handle, slots[slot] | fcntl.LOCK_NB)
                except BlockingIOError:
                    if not wait:
                        raise CacheBusy(f"{self.shown(key)}: another command has it") from None
                    if not waited:
                        self.say(f"{self.shown(key)}: waiting for another cache command on it")
                    waited = True
                    fcntl.flock(handle, slots[slot])
            yield waited

    def mkdir(self, key: str) -> None:
        """Make a Drive folder, one command at a time: two at once make two of one name."""
        self.prepare()
        with (self.state_dir / "mkdir").open("a") as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            self.rclone("mkdir", self.spec_of(key))

    @contextlib.contextmanager
    def scratch(self) -> Generator[Path]:
        """A folder of this command's own. Those of commands that were killed are removed."""
        work = self.state_dir / "work"
        for old in work.glob("*-*"):
            if not _alive(int(old.name.split("-")[0])):
                shutil.rmtree(old, ignore_errors=True)
        tmp = work / f"{os.getpid()}-{uuid.uuid4().hex}"
        tmp.mkdir(parents=True)
        try:
            yield tmp
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def reserve(self, tmp: Path, size: int) -> int:
        """Say in scratch folder `tmp` that `size` bytes are coming; the bytes the other commands
        now running said, so that together they leave the disk its free space."""
        (tmp / "bytes").write_text(str(size))
        others = [p for p in (self.state_dir / "work").glob("*/bytes") if p.parent != tmp]
        return sum(_number(p) for p in others)


def _slot(key: str) -> str:
    return hashlib.md5(key.encode(), usedforsecurity=False).hexdigest()[:2]


def _number(path: Path) -> int:
    try:
        return int(path.read_text() or 0)
    except FileNotFoundError:  # that command ended just now
        return 0


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True
