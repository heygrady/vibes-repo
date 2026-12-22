"""The host side of an asset's Drive home, staged as `vibes_asset.py` (docs/assets.md).

    python3 vibes_asset.py fetch   ROOT REL DEST    Drive to a verified replica
    python3 vibes_asset.py publish ROOT REL DEST    a verified replica to Drive

ROOT is the repo's Drive folder (`vibes_store.drive.from_spec`), REL the version's folder there,
DEST the replica. The manifest is written to Drive last, so a version with one is whole. A fetch
checks every file against it by sha256 before the replica is marked `VERIFIED`. Stdlib only.
"""

from __future__ import annotations

import fcntl
import hashlib
import importlib
import os
import shutil
import sys
import time
from pathlib import Path
from typing import Any

try:
    drive: Any = importlib.import_module("vibes_drive")  # staged beside this file
    budget: Any = importlib.import_module("vibes_budget")
except ImportError:
    drive = importlib.import_module("vibes_store.drive")
    budget = importlib.import_module("vibes_scheduler.budget_host")

MANIFEST, VERIFIED = "MANIFEST.sha256", "VERIFIED"
NOT_ON_DRIVE = 5
MAX_FILES = 5000  # Drive takes about two new files a second


def say(text: str) -> None:
    print(f"[assets] {text}", flush=True)


def rows(manifest: str) -> dict[str, tuple[str, int]]:
    """path -> (sha256, size) of a manifest's `sha256  size  path` lines."""
    out = {}
    for line in manifest.splitlines():
        digest, size, path = line.split("  ", 2)
        out[path] = (digest, int(size))
    return out


def sha256(path: Path) -> str:
    with path.open("rb") as f:
        digest = hashlib.sha256()
        while chunk := f.read(1 << 22):
            digest.update(chunk)
    return digest.hexdigest()


def wrong(folder: Path, manifest: str) -> str | None:
    """What keeps `folder` from being exactly the manifest's files, or None."""
    want = rows(manifest)
    have = {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
    have -= {MANIFEST, VERIFIED}
    if have != set(want):
        odd = sorted(have ^ set(want))
        return f"{len(odd)} file(s) missing or extra (e.g. {odd[0]})"
    for path, (digest, size) in want.items():
        if (folder / path).stat().st_size != size or sha256(folder / path) != digest:
            return f"{path} differs from the manifest"
    return None


def fetch(root: Any, rel: str, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with (dest.parent / f".{dest.name}.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # two jobs that need it: one downloads, one waits
        if (dest / VERIFIED).is_file():
            say(f"{dest} is already verified")
            return 0
        if not root.ls():
            raise drive.DriveError("the repo's Drive folder is empty or missing")
        if not root.exists(f"{rel}/{MANIFEST}"):
            say(f"no complete copy at {rel} on Drive")
            return NOT_ON_DRIVE
        t0 = time.time()
        manifest = root.read_bytes(f"{rel}/{MANIFEST}").decode()
        partial = dest.with_name(dest.name + ".from-drive")
        size = sum(s for _, s in rows(manifest).values())
        floor = budget.Limits.of(os.environ).floor
        if shutil.disk_usage(dest.parent).free - size < floor:
            say(f"{rel} is {budget.gib(size)}: it would leave less than {budget.gib(floor)} free. "
                "Nothing was downloaded")  # fmt: skip
            return 1
        partial.mkdir(exist_ok=True)
        root.copy_out(rel, partial)
        problem = wrong(partial, manifest)
        if problem:
            say(f"{rel}: {problem}; {partial} kept for a rerun")
            return 1
        (partial / MANIFEST).write_text(manifest)
        (partial / VERIFIED).write_text(time.strftime("%Y-%m-%dT%H:%M:%SZ\n", time.gmtime()))
        for p in partial.rglob("*"):
            if p.is_file():
                p.chmod(p.stat().st_mode & 0o555)
        if dest.exists():  # an unverified leftover: kept, never deleted here
            dest.rename(dest.with_name(f"{dest.name}.unverified-{int(t0)}"))
        partial.rename(dest)
        say(f"fetched {rel}: {size / 1e9:.2f} GB in {time.time() - t0:.0f} s, verified")
    return 0


def publish(root: Any, rel: str, dest: Path) -> int:
    if not (dest / VERIFIED).is_file():
        say(f"{dest} is not a verified replica on this host")
        return 1
    manifest = (dest / MANIFEST).read_text()
    want = rows(manifest)
    if root.exists(f"{rel}/{MANIFEST}"):
        same = root.read_bytes(f"{rel}/{MANIFEST}").decode() == manifest
        say(f"{rel} is already on Drive" + ("" if same else " with OTHER content"))
        return 0 if same else 1
    if len(want) > MAX_FILES:
        say(f"{rel} is {len(want)} files; pack it first (Drive takes about two new files a second)")
        return 1
    problem = wrong(dest, manifest)  # the replica may have changed since it was verified
    if problem:
        say(f"{dest}: {problem}")
        return 1
    t0 = time.time()
    staged = dest.parent / f".{dest.name}.to-drive-{os.getpid()}"
    try:
        for path in want:  # links, without the marks that belong to this host
            (staged / path).parent.mkdir(parents=True, exist_ok=True)
            os.link((dest / path).resolve(), staged / path)
        root.copy_in(staged, rel)
        on_drive = [(e.path, e.size) for e in root.ls(rel, recursive=True, files_only=True)]
        if sorted(on_drive) != sorted((p, size) for p, (_, size) in want.items()):
            say(f"{rel}: Drive does not hold exactly the manifest's files")
            return 1
        root.write_bytes(f"{rel}/{MANIFEST}", manifest.encode())
    finally:
        shutil.rmtree(staged, ignore_errors=True)
    say(f"published {rel}: {len(want)} files in {time.time() - t0:.0f} s")
    return 0


def main(argv: list[str]) -> int:
    if len(argv) != 4 or argv[0] not in ("fetch", "publish"):
        print(__doc__, file=sys.stderr)
        return 2
    os.environ.setdefault("RCLONE_TRANSFERS", "4")
    os.environ.setdefault("RCLONE_MULTI_THREAD_STREAMS", "8")
    mount = os.environ.get("DRIVE_MOUNT")
    if mount and not drive.wait_for_mount(mount, 3600, say=say):
        return 3
    try:
        step = fetch if argv[0] == "fetch" else publish
        return step(drive.from_spec(argv[1]), argv[2], Path(argv[3]))
    except OSError as e:
        say(f"{argv[0]} failed: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
