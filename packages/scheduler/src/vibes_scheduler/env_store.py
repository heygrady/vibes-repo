"""The environment store on a host, and its Drive tier: run on the host by the driver and by
`clean`, and imported by the launcher and its tests (docs/scheduler.md#environments).

Stdlib only, no package imports but `vibes_store.drive` (itself stdlib only): the launcher stages
this file on the host as `vibes_env_store.py` (beside `env_host.py` as `vibes_env_host.py` and
`vibes_store/drive.py` as `vibes_drive.py`) for the host's `python3` (3.10 or later).

This module holds the key (`env_key`, the platform tag) and the Drive tier
(`<recipe>-<key>.tar.zst` + `.json`, sha-checked `restore` and `save`); `env_host` holds eviction
and the host command line.
"""

from __future__ import annotations

import dataclasses
import hashlib
import importlib
import json
import os
import platform
import re
import shutil
import subprocess
import sys
import time
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

try:
    from vibes_store import drive
except ImportError:  # on the host: vibes_store/drive.py staged beside this file as vibes_drive.py
    drive = importlib.import_module("vibes_drive")

RECIPE = re.compile(r"^[a-z0-9][a-z0-9._]*(?:-[a-z0-9._]+)*$")
NAME = re.compile(r"^(?P<recipe>[a-z0-9][a-z0-9._-]*)-(?P<key>[0-9a-f]{16})$")
LOCK_NAMES = ("uv.lock", "pyproject.toml", "package.json", "yarn.lock")
PRUNED = ("in", "out", "work", ".venv", "node_modules", ".git")
TAR = ".tar.zst"
DAY = 86400


def say(text: str) -> None:
    print(f"[env] {text}", flush=True)


# --- the key ----------------------------------------------------------------------------------


def platform_tag(os_release: str, py: tuple[int, int], smi: str | None) -> str:
    """`<os><version>-py<M.m>-cuda<driver major>-sm<cap>`, or `...-cpu` with no GPU: what a built
    environment depends on beyond its recipe (wheels, the interpreter, the CUDA driver)."""
    fields = dict(
        line.split("=", 1) for line in os_release.splitlines() if "=" in line and line[0] != "#"
    )
    os_id = (fields.get("ID", "unknown") + fields.get("VERSION_ID", "")).replace('"', "")
    head = f"{os_id}-py{py[0]}.{py[1]}"
    if not smi:
        return f"{head}-cpu"
    m = re.match(r"^\s*(\d+)\.[\d.]*\s*,\s*(\d+)\.(\d+)\s*$", smi.splitlines()[0])
    if not m:
        return f"{head}-gpu-unknown"
    return f"{head}-cuda{m[1]}-sm{m[2]}{m[3]}"


def with_image(platform: str, image: str | None) -> str:
    """The platform tag of an environment built and used inside a container. The image owns the OS
    and the interpreter, so the host's `<os>-py<M.m>-` head is dropped (it would name the host's
    Python, not the one the venv runs); the host still gives the GPU part (`cuda<driver>-sm<cap>`
    or `cpu`), and the image reference (`+<image>`) makes a rebuilt image a new key."""
    if not image:
        return platform
    gpu = re.sub(r"^.*?-py\d+\.\d+-", "", platform)
    return f"{gpu}+" + re.sub(r"\s+", "_", image)


def read_platform() -> str:
    """This host's platform tag (`platform_tag` over /etc/os-release, python3, nvidia-smi)."""
    try:
        os_release = Path("/etc/os-release").read_text()
    except OSError:
        os_release = f"ID={sys.platform}"
        if sys.platform == "darwin":  # wheels depend on the macOS release and the chip
            mac = platform.mac_ver()[0].split(".")[0]
            os_release = f"ID=macos\nVERSION_ID={mac}-{platform.machine()}"
    smi: str | None = None
    if shutil.which("nvidia-smi"):
        done = subprocess.run(
            ["nvidia-smi", "--query-gpu=driver_version,compute_cap", "--format=csv,noheader"],
            capture_output=True,
            text=True,
            check=False,
        )
        smi = done.stdout.strip() if done.returncode == 0 and done.stdout.strip() else None
    return platform_tag(os_release, (sys.version_info[0], sys.version_info[1]), smi)


def lock_files(run_dir: Path) -> list[Path]:
    """The uploaded dependency files the driver's `SETUP_KEY` hashes: uv.lock, pyproject.toml,
    package.json, yarn.lock, requirements*.txt, outside in/, out/, work/ and installed trees."""
    found = []
    for here, dirs, files in os.walk(run_dir):
        dirs[:] = sorted(d for d in dirs if d not in PRUNED)
        for f in files:
            if f in LOCK_NAMES or (f.startswith("requirements") and f.endswith(".txt")):
                found.append(Path(here) / f)
    return sorted(found, key=lambda p: p.relative_to(run_dir).as_posix())


def locks_digest(run_dir: Path) -> str:
    h = hashlib.sha256()
    for path in lock_files(run_dir):
        h.update(path.relative_to(run_dir).as_posix().encode() + b"\0" + path.read_bytes())
    return h.hexdigest()


def env_key(recipe: str, digest: str, locks: str, platform: str, envs_dir: str) -> str:
    """The 16-hex key: the recipe's setup script and inputs (`digest`, made by the launcher), the
    uploaded lock files, the platform tag and the store's absolute path (an environment restored
    from the tier works only at the path it was built at)."""
    text = f"{recipe}\n{digest}\n{locks}\n{platform}\n{envs_dir.rstrip('/')}\n"
    return hashlib.sha256(text.encode()).hexdigest()[:16]


# --- the Drive tier ----------------------------------------------------------------------------


@dataclass(frozen=True)
class Meta:
    name: str
    bytes: int
    sha256: str
    platform: str
    built_at: str
    last_used: float

    def text(self) -> str:
        return json.dumps(self.__dict__, indent=2) + "\n"

    @classmethod
    def parse(cls, text: str) -> Meta | None:
        try:
            raw = json.loads(text)
            return cls(
                str(raw["name"]), int(raw["bytes"]), str(raw["sha256"]), str(raw["platform"]),
                str(raw["built_at"]), float(raw.get("last_used") or 0),
            )  # fmt: skip
        except (ValueError, KeyError, TypeError):
            return None


class Tier:
    """The Drive tier over a `vibes_store.drive` volume (a mount or rclone): the five verbs
    `restore`, `save` and eviction use."""

    def __init__(self, volume: drive.DriveVolume) -> None:
        self.volume = volume

    def read(self, name: str) -> bytes | None:
        try:
            return self.volume.read_bytes(name)
        except OSError:
            return None

    def fetch(self, name: str, dest: Path) -> None:
        self.volume.copy_out(name, dest)

    def put(self, src: Path, name: str) -> None:
        """Copy in whole: a temporary then a rename on a mount, one upload through rclone."""
        self.volume.copy_in(src, name)

    def names(self) -> list[tuple[str, int, float]]:
        """(name, bytes, mtime) of every file in the tier."""
        try:
            entries = self.volume.ls()
        except OSError:
            return []
        return [(e.path, e.size, e.mtime) for e in entries if not e.is_dir]

    def delete(self, name: str) -> None:
        self.volume.delete(name)


class MountTier(Tier):
    """A tier folder on a mounted filesystem (Colab's Drive mount)."""

    def __init__(self, folder: str) -> None:
        super().__init__(drive.MountVolume(folder))


Unpack = Callable[[Path, Path], None]
Pack = Callable[[Path, Path], None]


def _pipe(first: list[str], second: list[str]) -> None:
    """`first | second`, each checked (tar's own -I takes no arguments on BSD tar)."""
    head = subprocess.Popen(first, stdout=subprocess.PIPE)
    tail = subprocess.run(second, stdin=head.stdout, check=False)
    if head.stdout:
        head.stdout.close()
    if head.wait() != 0 or tail.returncode != 0:
        raise subprocess.CalledProcessError(head.returncode or tail.returncode, first + second)


def zstd_unpack(archive: Path, dest: Path) -> None:
    _pipe(["zstd", "-dcq", str(archive)], ["tar", "-xf", "-", "-C", str(dest)])


def zstd_pack(env_dir: Path, archive: Path) -> None:
    _pipe(
        ["tar", "-cf", "-", "-C", str(env_dir.parent), env_dir.name],
        ["zstd", "-T0", "-3", "-q", "-f", "-o", str(archive)],
    )


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def restore(tier: Tier, envs: Path, name: str, platform: str, unpack: Unpack = zstd_unpack) -> bool:
    """Restore `<envs>/<name>` from the tier: True when it is whole (`READY`). A missing entry,
    another platform or a sha mismatch is a miss; a bad entry is deleted, so the build's save
    replaces it."""
    raw = tier.read(name + ".json")
    meta = Meta.parse(raw.decode()) if raw else None
    if meta is None:
        say(f"{name}: not on the Drive tier")
        return False
    if meta.platform != platform:
        say(f"WARNING: {name}: the tier copy is for {meta.platform}, this host is {platform}")
        return False
    local = envs / f".restore-{name}{TAR}"
    stage = envs / f".restore-{name}.d"
    try:
        tier.fetch(name + TAR, local)
        got = sha256_of(local)
        if got != meta.sha256 or local.stat().st_size != meta.bytes:
            say(f"WARNING: {name}: the tier copy fails its sha256 or size: deleted, building")
            tier.delete(name + ".json")
            tier.delete(name + TAR)
            return False
        shutil.rmtree(stage, ignore_errors=True)
        stage.mkdir(parents=True)
        unpack(local, stage)
        if not (stage / name / "READY").is_file():
            say(f"WARNING: {name}: the tier copy has no READY: building")
            return False
        shutil.rmtree(envs / name, ignore_errors=True)
        os.replace(stage / name, envs / name)
    except (OSError, subprocess.CalledProcessError) as e:
        say(f"WARNING: {name}: restore failed ({e}): building")
        return False
    finally:
        local.unlink(missing_ok=True)
        shutil.rmtree(stage, ignore_errors=True)
    touch_tier(tier, meta, envs)
    say(f"{name}: restored from the Drive tier ({meta.bytes / 2**30:.1f} GiB)")
    return True


def touch_tier(tier: Tier, meta: Meta, envs: Path, now: float | None = None) -> None:
    """Rewrite the tier's `.json` with this use, so its eviction reads last use, not build."""
    tmp = envs / f".meta-{meta.name}.json"
    try:
        tmp.write_text(dataclasses.replace(meta, last_used=now or time.time()).text())
        tier.put(tmp, meta.name + ".json")
    except OSError as e:
        say(f"WARNING: {meta.name}: last use not recorded on the tier ({e})")
    finally:
        tmp.unlink(missing_ok=True)


def save(tier: Tier, envs: Path, name: str, platform: str, pack: Pack = zstd_pack) -> bool:
    """Save a whole environment to the tier when the tier lacks it: the archive first, the
    `.json` last (a reader takes the `.json` as the commit). True when saved."""
    if tier.read(name + ".json") is not None:
        say(f"{name}: already on the Drive tier")
        return False
    local = envs / f".save-{name}{TAR}"
    meta_file = envs / f".save-{name}.json"
    try:
        pack(envs / name, local)
        meta = Meta(name, local.stat().st_size, sha256_of(local), platform,
                    time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), time.time())  # fmt: skip
        tier.put(local, name + TAR)
        meta_file.write_text(meta.text())
        tier.put(meta_file, name + ".json")
    except (OSError, subprocess.CalledProcessError) as e:
        say(f"WARNING: {name}: not saved to the Drive tier ({e})")
        return False
    finally:
        local.unlink(missing_ok=True)
        meta_file.unlink(missing_ok=True)
    say(f"{name}: saved to the Drive tier ({meta.bytes / 2**30:.1f} GiB)")
    return True
