"""One Google Drive volume (docs/drive.md): a folder on Drive reached through a mount (Colab's
`/content/drive/MyDrive`, or any host with one) or through an rclone remote (the Mac, a cloud
GPU), with one set of operations: `exists`, `ls`, `read_bytes`/`read_json`, `write_bytes`,
`copy_in`/`copy_out`, `move_in`, `delete`, `parity`, and `wait_for_mount`.

Stdlib only, no package-relative imports: vibes-scheduler stages this file on a host as
`vibes_drive.py` for the host's `python3` (3.10 or later), so it must import alone.

Writes never show half a file: on a mount, a temporary `.<name>.tmp-<pid>` beside the target,
then a rename (renames on Colab's mount work, measured 2026-12-18); through rclone, Drive commits
an upload whole, so `copyto`/`rcat` go straight to the name.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shlex
import shutil
import stat
import subprocess
import sys
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

Run = Callable[..., "subprocess.CompletedProcess[Any]"]
COLAB_MOUNT = "/content/drive/MyDrive"
# A mount answers each file in about a second whatever its size, so many are asked for at once.
MOUNT_WORKERS = 32


class DriveError(OSError):
    """A Drive operation failed (rclone's exit code and the tail of its stderr in the message)."""


@dataclass(frozen=True)
class Entry:
    path: str  # relative to the folder listed, `/`-separated
    size: int
    is_dir: bool = False
    mtime: float = 0.0  # 0.0 when unknown (rclone listings)
    md5: str | None = None  # only with `ls(hashes=True)`; None for folders or no hash
    id: str | None = None  # Drive's file id with `ls(hashes=True)` through rclone; None on a mount


@dataclass(frozen=True)
class Parity:
    """Name and size compare of a local tree and a Drive folder (files only)."""

    only_local: list[str] = field(default_factory=list)
    only_drive: list[str] = field(default_factory=list)
    size_differs: list[tuple[str, int, int]] = field(default_factory=list)  # (path, local, drive)

    @property
    def ok(self) -> bool:
        return not (self.only_local or self.only_drive or self.size_differs)

    def lines(self) -> list[str]:
        out = [f"only local: {p}" for p in self.only_local]
        out += [f"only on Drive: {p}" for p in self.only_drive]
        out += [f"size differs: {p} (local {a}, Drive {b})" for p, a, b in self.size_differs]
        return out


def _join(base: str, rel: str) -> str:
    rel = rel.strip("/")
    if any(part == ".." for part in rel.split("/")):
        raise ValueError(f"{rel!r}: no `..` in a Drive path")
    if not rel:
        return base
    return f"{base}{rel}" if base.endswith((":", "/")) else f"{base}/{rel}"


def _glob_match(pattern: str, path: str) -> bool:
    """rclone filter globs: `*` stays inside one path part, `**` crosses parts, `?` is one
    character; a pattern with no `/` matches the name at any depth."""
    if "/" not in pattern:
        path = path.rsplit("/", 1)[-1]
    rx = re.escape(pattern.lstrip("/")).replace(r"\*\*", "\x00").replace(r"\*", "[^/]*")
    rx = rx.replace("\x00", ".*").replace(r"\?", "[^/]")
    return re.fullmatch(rx, path) is not None


def matches(patterns: Sequence[str], path: str) -> bool:
    """`path` fits one of these globs (rclone's: `core/**` is everything under `core`)."""
    return any(_glob_match(p, path) for p in patterns)


def _md5(path: Path) -> str:
    digest = hashlib.md5()  # noqa: S324 (Drive's own checksum, not security)
    with path.open("rb") as f:
        while chunk := f.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def _local_files(local: Path) -> dict[str, int]:
    if local.is_file():
        return {local.name: local.stat().st_size}
    return {
        p.relative_to(local).as_posix(): p.stat().st_size for p in local.rglob("*") if p.is_file()
    }


class DriveVolume:
    """A Drive folder. Paths are relative to it, `/`-separated; `""` is the folder itself."""

    root: str

    def child(self, rel: str) -> DriveVolume:
        raise NotImplementedError

    def exists(self, rel: str = "") -> bool:
        raise NotImplementedError

    def ls(
        self,
        rel: str = "",
        *,
        recursive: bool = False,
        sizes: bool = True,
        files_only: bool = False,
        include: str | None = None,
        hashes: bool = False,
    ) -> list[Entry]:
        raise NotImplementedError

    def read_bytes(self, rel: str) -> bytes:
        raise NotImplementedError

    def read_json(self, rel: str) -> Any:
        return json.loads(self.read_bytes(rel))

    def write_bytes(self, rel: str, data: bytes) -> None:
        raise NotImplementedError

    def write_json(self, rel: str, obj: Any) -> None:
        self.write_bytes(rel, (json.dumps(obj, indent=2) + "\n").encode())

    def copy_in(self, local: Path, rel: str = "") -> None:
        """A local file to `rel`, or a local folder's contents into `rel`."""
        raise NotImplementedError

    def copy_out(self, rel: str, local: Path, files: Sequence[str] | None = None) -> None:
        """The file `rel` to `local`, or the folder `rel`'s contents into `local`: all of them, or
        only `files` (paths inside the folder)."""
        raise NotImplementedError

    def move_in(self, local: Path, rel: str = "") -> None:
        """Like `copy_in`, then nothing is left local: the file is gone, or the folder with
        everything under it."""
        raise NotImplementedError

    def delete(self, rel: str) -> None:
        """Delete one file; a missing file is fine."""
        raise NotImplementedError

    def copy_in_command(self, local: str, rel: str = "", *, dry_run: bool = False) -> str:
        """`copy_in` of a folder as one shell line, for the machine that holds the volume."""
        raise NotImplementedError

    def copy_out_command(self, rel: str, local: str, *, dry_run: bool = False) -> str:
        raise NotImplementedError

    def parity(self, local: Path, rel: str = "") -> Parity:
        """Every file under `local` against the Drive folder `rel`, by name and size."""
        mine = _local_files(local)
        theirs = {e.path: e.size for e in self.ls(rel, recursive=True, files_only=True)}
        return Parity(
            sorted(set(mine) - set(theirs)),
            sorted(set(theirs) - set(mine)),
            sorted(
                (p, mine[p], theirs[p]) for p in set(mine) & set(theirs) if mine[p] != theirs[p]
            ),
        )


class MountVolume(DriveVolume):
    """A Drive folder on a mounted filesystem. On Colab the mount acts as the owner."""

    def __init__(self, root: str | Path) -> None:
        self.root = str(root).rstrip("/") or "/"
        self.folder = Path(self.root)

    def __repr__(self) -> str:
        return f"MountVolume({self.root!r})"

    def _path(self, rel: str) -> Path:
        return Path(_join(self.root, rel))

    def child(self, rel: str) -> MountVolume:
        return MountVolume(self._path(rel))

    def exists(self, rel: str = "") -> bool:
        return self._path(rel).exists()

    def ls(
        self,
        rel: str = "",
        *,
        recursive: bool = False,
        sizes: bool = True,
        files_only: bool = False,
        include: str | None = None,
        hashes: bool = False,
    ) -> list[Entry]:
        base = self._path(rel)
        if not base.is_dir():
            return []
        out = []
        paths = sorted(base.rglob("*") if recursive else base.iterdir())
        with ThreadPoolExecutor(MOUNT_WORKERS) as pool:
            stats = list(pool.map(Path.stat, paths))
        for p, st in zip(paths, stats, strict=True):
            is_dir = stat.S_ISDIR(st.st_mode)
            name = p.relative_to(base).as_posix()
            if (is_dir and files_only) or (include and not _glob_match(include, name)):
                continue
            size = 0 if is_dir or not sizes else st.st_size
            md5 = _md5(p) if hashes and not is_dir else None
            out.append(Entry(name, size, is_dir, st.st_mtime if sizes else 0, md5))
        return out

    def read_bytes(self, rel: str) -> bytes:
        return self._path(rel).read_bytes()

    def _commit(self, rel: str, fill: Callable[[Path], object]) -> None:
        dest = self._path(rel)
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.parent / f".{dest.name}.tmp-{os.getpid()}"
        try:
            fill(tmp)
            os.replace(tmp, dest)
        finally:
            tmp.unlink(missing_ok=True)

    def write_bytes(self, rel: str, data: bytes) -> None:
        self._commit(rel, lambda tmp: tmp.write_bytes(data))

    def copy_in(self, local: Path, rel: str = "") -> None:
        if local.is_dir():
            for sub in _local_files(local):
                self.copy_in(local / sub, _join(rel, sub) if rel else sub)
            return
        self._commit(rel or local.name, lambda tmp: shutil.copyfile(local, tmp))

    def copy_out(self, rel: str, local: Path, files: Sequence[str] | None = None) -> None:
        src = self._path(rel)
        if src.is_dir():
            names = list(_local_files(src)) if files is None else files
            local.mkdir(parents=True, exist_ok=True)
            for folder in {(local / n).parent for n in names}:
                folder.mkdir(parents=True, exist_ok=True)
            with ThreadPoolExecutor(MOUNT_WORKERS) as pool:
                for _ in pool.map(lambda n: shutil.copy2(src / n, local / n), names):
                    pass  # raises the first failure
            return
        local.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, local)

    def move_in(self, local: Path, rel: str = "") -> None:
        self.copy_in(local, rel)
        if local.is_dir():
            shutil.rmtree(local)
        else:
            local.unlink()

    def delete(self, rel: str) -> None:
        self._path(rel).unlink(missing_ok=True)

    def copy_in_command(self, local: str, rel: str = "", *, dry_run: bool = False) -> str:
        return _cp_command(local, str(self._path(rel)), dry_run)

    def copy_out_command(self, rel: str, local: str, *, dry_run: bool = False) -> str:
        return _cp_command(str(self._path(rel)), local, dry_run)


def _cp_command(src: str, dst: str, dry_run: bool) -> str:
    q_src, q_dst = shlex.quote(src), shlex.quote(dst)
    prefix = "echo [dry-run] " if dry_run else ""
    return f"{prefix}mkdir -p {q_dst} && {prefix}cp -a {q_src}/. {q_dst}/"


class RcloneVolume(DriveVolume):
    """A Drive folder through an rclone remote spec (`gdrive:projects/<repo>`). From the Mac,
    `gdrive:` is rooted by folder id at the repo folder; My Drive's root is
    `gdrive,root_folder_id=root:`. Each machine has its own login; none is copied to another."""

    def __init__(self, spec: str, *, run: Run | None = None, rclone: str = "rclone") -> None:
        self.root = spec if spec.endswith(":") else spec.rstrip("/")
        self.run = run or subprocess.run
        self.rclone = rclone

    def __repr__(self) -> str:
        return f"RcloneVolume({self.root!r})"

    def child(self, rel: str) -> RcloneVolume:
        return RcloneVolume(_join(self.root, rel), run=self.run, rclone=self.rclone)

    def _rc(self, *args: str, data: bytes | None = None) -> subprocess.CompletedProcess[Any]:
        kw: dict[str, Any] = {"capture_output": True, "check": False}
        if data is not None:
            kw["input"] = data
        return self.run([self.rclone, *args], **kw)

    def _ok(self, done: subprocess.CompletedProcess[Any], what: str) -> bytes:
        out = done.stdout or b""
        if done.returncode != 0:
            err = done.stderr or b""
            err = err.decode(errors="replace") if isinstance(err, bytes) else err
            raise DriveError(f"rclone {what} failed ({done.returncode}): {err.strip()[-300:]}")
        return out if isinstance(out, bytes) else out.encode()

    def exists(self, rel: str = "") -> bool:
        done = self._rc("lsjson", "--stat", _join(self.root, rel))
        return done.returncode == 0

    def ls(
        self,
        rel: str = "",
        *,
        recursive: bool = False,
        sizes: bool = True,
        files_only: bool = False,
        include: str | None = None,
        hashes: bool = False,
        fast: bool = False,
    ) -> list[Entry]:
        args = ["lsjson"] + (["-R"] if recursive else []) + (["--files-only"] if files_only else [])
        if not sizes:
            args += ["--no-modtime", "--no-mimetype"]
        if hashes:
            args += ["--hash", "--hash-type", "md5"]
        if fast:  # many folders per request: for a listing of a whole tree
            args += ["--fast-list"]
        if include:
            args += ["--include", include]
        spec = _join(self.root, rel)
        rows = json.loads(self._ok(self._rc(*args, spec), f"lsjson {spec}") or b"[]")
        return [
            Entry(
                r["Path"],
                max(int(r.get("Size", 0)), 0),
                bool(r.get("IsDir")),
                md5=(r.get("Hashes") or {}).get("md5"),
                id=r.get("ID") if hashes else None,
            )
            for r in rows
            if not (files_only and r.get("IsDir"))
        ]

    def read_bytes(self, rel: str) -> bytes:
        spec = _join(self.root, rel)
        return self._ok(self._rc("cat", spec), f"cat {spec}")

    def write_bytes(self, rel: str, data: bytes) -> None:
        spec = _join(self.root, rel)
        self._ok(self._rc("rcat", spec, data=data), f"rcat {spec}")

    def copy_in(self, local: Path, rel: str = "") -> None:
        if local.is_dir():
            spec = _join(self.root, rel)
            self._ok(self._rc("copy", str(local), spec), f"copy {local} {spec}")
            return
        spec = _join(self.root, rel or local.name)
        self._ok(self._rc("copyto", str(local), spec), f"copyto {spec}")

    def copy_out(self, rel: str, local: Path, files: Sequence[str] | None = None) -> None:
        spec = _join(self.root, rel)
        if files is not None:
            names = "".join(f"{f}\n" for f in files).encode()
            done = self._rc("copy", "--files-from-raw", "-", spec, str(local), data=names)
            self._ok(done, f"copy {spec}")
            return
        stat = json.loads(self._ok(self._rc("lsjson", "--stat", spec), f"lsjson --stat {spec}"))
        verb = "copy" if stat.get("IsDir") else "copyto"
        self._ok(self._rc(verb, spec, str(local)), f"{verb} {spec}")

    def move_in(self, local: Path, rel: str = "") -> None:
        if local.is_dir():
            spec = _join(self.root, rel)
            self._ok(
                self._rc("move", "--delete-empty-src-dirs", str(local), spec),
                f"move {local} {spec}",
            )
            return
        spec = _join(self.root, rel or local.name)
        self._ok(self._rc("moveto", str(local), spec), f"moveto {spec}")

    def delete(self, rel: str) -> None:
        self._rc("deletefile", _join(self.root, rel))

    def copy_in_command(self, local: str, rel: str = "", *, dry_run: bool = False) -> str:
        flag = " --dry-run" if dry_run else ""
        spec = _join(self.root, rel)
        return f"{self.rclone} copy{flag} {shlex.quote(local)} {shlex.quote(spec)}"

    def copy_out_command(self, rel: str, local: str, *, dry_run: bool = False) -> str:
        flag = " --dry-run" if dry_run else ""
        spec = _join(self.root, rel)
        return f"{self.rclone} copy{flag} {shlex.quote(spec)} {shlex.quote(local)}"


def volume(
    *, mount: str | None = None, remote: str | None = None, path: str = "", run: Run | None = None
) -> DriveVolume:
    """The Drive folder `path` (such as `projects/<repo>`): under `mount` when the machine has
    one, else through the rclone `remote` (a name such as `gdrive`, or `gdrive,opt=v`)."""
    if mount:
        return MountVolume(_join(mount.rstrip("/"), path))
    if remote:
        return RcloneVolume(_join(remote.rstrip(":") + ":", path), run=run)
    raise DriveError("no Drive mount and no rclone remote configured")


def from_spec(spec: str, *, run: Run | None = None) -> DriveVolume:
    """`rclone:<remote>:<path>` is an rclone volume; anything else a mounted folder."""
    if spec.startswith("rclone:"):
        return RcloneVolume(spec.removeprefix("rclone:"), run=run)
    return MountVolume(spec)


def wait_for_mount(
    path: str | Path,
    timeout: float,
    *,
    say: Callable[[str], None] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    step: float = 5,
    every: float = 300,
) -> bool:
    """Wait up to `timeout` seconds for `path` to be a folder (Drive mounted). Says
    `waiting for Drive mount at <path>` at the start and every `every` seconds, and
    `Drive is not mounted at <path> after <n>s` when it gives up (False)."""
    say = say or (lambda text: print(text, file=sys.stderr, flush=True))
    gate, waited = Path(path), 0.0
    while not gate.is_dir():
        if waited >= timeout:
            say(f"Drive is not mounted at {gate} after {waited:.0f}s")
            return False
        if waited % every < step:
            say(
                f"waiting for Drive mount at {gate} (up to {timeout:.0f}s; on Colab the owner "
                "mounts it: colab drivemount -s <session>)"
            )
        sleep(step)
        waited += step
    return True
