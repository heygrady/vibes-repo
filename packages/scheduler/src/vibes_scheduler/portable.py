"""Shell forms that read the same on Linux and macOS, written once.

The driver and the host commands run on Linux hosts (GNU tools) and on a Mac (bash 3.2, BSD tools,
no `setsid`, `flock` or `nproc`). Each form uses the GNU tool where there is one, so a Linux host
runs what it always ran, and falls back where there is none.
"""

from __future__ import annotations

import shlex

CPUS = "$(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN)"

# `flock -x|-s FD` where the command is missing: the lock belongs to the open descriptor, which
# the shell keeps, so it outlives the python that took it.
FLOCK = """command -v flock >/dev/null || flock() {
  python3 -c 'import fcntl, sys
fcntl.flock(int(sys.argv[2]), fcntl.LOCK_EX if sys.argv[1] == "-x" else fcntl.LOCK_SH)' "$1" "$2"
}"""


def free_gib(root: str) -> str:
    """Prints the free space of ROOT's filesystem as `123G`."""
    gnu, posix = f"df -BG --output=avail {root}", f"df -Pk {root}"
    return (
        f"if df -BG --output=avail / >/dev/null 2>&1; then {gnu} | tail -1; "
        f"else {posix} | awk 'END {{printf \"%dG\\n\", $4 / 1048576}}'; fi"
    )


def used_gib(root: str) -> str:
    """Prints `disk_used 12G` for the folder ROOT."""
    return (
        "if du -sBG /dev/null >/dev/null 2>&1; "
        f"then du -sBG {root} 2>/dev/null | awk '{{print \"disk_used \" $1}}'; "
        f"else du -sk {root} 2>/dev/null | "
        "awk '{printf \"disk_used %dG\\n\", ($1 + 1048575) / 1048576}'; fi"
    )


def broken_links(root: str, more: str) -> str:
    """Prints every broken symlink under ROOT that passes the find tests in MORE."""
    q = shlex.quote(root)
    return (
        f"if find /dev/null -xtype l >/dev/null 2>&1; then find {q} -xtype l {more} 2>/dev/null; "
        f"else find {q} -type l {more} ! -exec test -e {{}} \\; -print 2>/dev/null; fi; true"
    )
