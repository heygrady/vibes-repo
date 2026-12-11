"""A pytest plugin: test temp folders live in RAM.

Every pytest run puts its base temp folder (so ``tmp_path``) and ``TMPDIR`` (so ``tempfile`` and
child processes) on a RAM-backed folder: zero writes to the SSD, real OS semantics, no
monkeypatching (a fake file system patches every module and leaked state; this does neither).

- Linux: ``/dev/shm`` (tmpfs).
- macOS: a RAM disk mounted at ``/Volumes/VibesTestRAM``, created once per boot with
  ``hdiutil``/``diskutil`` (no sudo); ``vibes-test-ram-temp eject`` removes it.
- Each run gets its own folder (``pytest-<repo>-<pid>``) so concurrent runs never collide, and
  removes it when the run ends; folders of runs that died are pruned at the next start.
- ``VIBES_TEST_RAM_ROOT=<folder>`` names the RAM folder instead (another tmpfs; the plugin's own
  tests).
- No RAM root (or ``VIBES_TEST_RAM=0``, or an explicit ``--basetemp``): nothing changes.

Under xdist the controller chooses the folder before the workers start; they inherit ``TMPDIR``
and pytest gives each worker its own ``tmp_path`` below the base.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path

import pytest

MAC_VOLUME = "VibesTestRAM"
MAC_SECTORS = 2 * 1024 * 1024  # 512-byte sectors: 1 GiB
PREFIX = "pytest-"


def mac_mount() -> Path:
    return Path("/Volumes") / MAC_VOLUME


def ram_root(
    platform: str = sys.platform,
    exists: Callable[[Path], bool] = Path.is_dir,
    writable: Callable[[Path], bool] = lambda p: os.access(p, os.W_OK),
    create_mac: Callable[[], bool] | None = None,
) -> Path | None:
    """The RAM-backed folder for this machine, creating the macOS RAM disk if missing; or None."""
    if platform.startswith("linux"):
        shm = Path("/dev/shm")
        return shm if exists(shm) and writable(shm) else None
    if platform == "darwin":
        mount = mac_mount()
        if not exists(mount) and not (create_mac or create_mac_ram_disk)():
            return None
        return mount if exists(mount) and writable(mount) else None
    return None


def create_mac_ram_disk() -> bool:
    """Attach and format a 1 GiB RAM disk at /Volumes/VibesTestRAM (no sudo). True on success."""
    try:
        attached = subprocess.run(
            ["hdiutil", "attach", "-nomount", f"ram://{MAC_SECTORS}"],
            capture_output=True,
            text=True,
            check=True,
            timeout=30,
        )
        device = attached.stdout.strip().split()[0]
        subprocess.run(
            ["diskutil", "erasevolume", "APFS", MAC_VOLUME, device],
            capture_output=True,
            check=True,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError, IndexError):
        return False
    return mac_mount().is_dir()


def run_folder(root: Path, repo: str, pid: int) -> Path:
    return root / f"{PREFIX}{repo}-{pid}"


def pid_alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def prune_dead_runs(root: Path, alive: Callable[[int], bool] = pid_alive) -> list[Path]:
    """Remove run folders whose process is gone (a run killed before it cleaned up)."""
    removed = []
    for folder in root.glob(f"{PREFIX}*-*"):
        pid = folder.name.rsplit("-", 1)[-1]
        if pid.isdigit() and not alive(int(pid)):
            shutil.rmtree(folder, ignore_errors=True)
            removed.append(folder)
    return removed


_OWNED = pytest.StashKey[Path]()


@pytest.hookimpl(tryfirst=True)
def pytest_configure(config: pytest.Config) -> None:
    if hasattr(config, "workerinput"):  # an xdist worker: the controller already chose
        return
    if os.environ.get("VIBES_TEST_RAM") == "0" or config.option.basetemp:
        return
    named = os.environ.get("VIBES_TEST_RAM_ROOT")
    root = Path(named) if named else ram_root()
    if root is None or not root.is_dir():
        return
    prune_dead_runs(root)
    folder = run_folder(root, config.rootpath.name, os.getpid())
    temp = folder / "tmp"
    temp.mkdir(parents=True, exist_ok=True)
    config.option.basetemp = str(folder / "basetemp")
    os.environ["TMPDIR"] = str(temp)
    tempfile.tempdir = str(temp)
    config.stash[_OWNED] = folder


def pytest_report_header(config: pytest.Config) -> str | None:
    folder = config.stash.get(_OWNED, None)
    return f"temp: RAM ({folder})" if folder else None


def pytest_unconfigure(config: pytest.Config) -> None:
    folder = config.stash.get(_OWNED, None)
    if folder is not None:
        shutil.rmtree(folder, ignore_errors=True)


def main(argv: list[str] | None = None) -> int:
    """``vibes-test-ram-temp eject``: detach the macOS RAM disk (it frees its memory)."""
    args = sys.argv[1:] if argv is None else argv
    if args != ["eject"]:
        print("usage: vibes-test-ram-temp eject", file=sys.stderr)
        return 2
    if sys.platform != "darwin" or not mac_mount().is_dir():
        return 0
    return subprocess.run(["diskutil", "eject", str(mac_mount())], check=False).returncode
