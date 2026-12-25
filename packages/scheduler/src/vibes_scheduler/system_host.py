"""Meeting a job's `host.system` on the machine it is about to run on (system.py has the list).

A host that runs containers needs nothing here: its driver builds the image. Elsewhere this runs
over ssh before the uploads: a Debian machine where the login is root gets what is missing, and
any other machine is only checked, so a lack is said before the job starts and not from inside it.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from . import matching, system
from .log import die, say

if TYPE_CHECKING:
    from .host import Ctx
    from .repo import Host

INSTALL_S = 900

# What a Mac needs for a Debian package: Homebrew's name for it, and a test that it is there.
BREW = {
    "poppler-utils": ("poppler", "command -v pdftoppm"),
    "libgomp1": (
        "libomp",
        "ls /opt/homebrew/opt/libomp/lib/libomp.dylib || ls /usr/local/opt/libomp/lib/libomp.dylib",
    ),
}
ON_EVERY_MAC = {"ca-certificates", "curl", "gcc", "g++", "make", "build-essential", "libc6-dev"}


def in_an_image(conf: Host) -> bool:
    """Whether this host meets the list with a container image."""
    return bool(matching.facts(conf).containers) and not conf.is_local


def debian_script(names: tuple[str, ...]) -> str:
    """Install what is missing, and uv when there is none; safe to repeat, and quick when all is
    there. A package can be there under another name that provides it: Ubuntu 24.04's
    `libglib2.0-0t64` is `libglib2.0-0`. The last line is `ready <what was added>`, or why not."""
    return f"""need=""
if command -v dpkg-query >/dev/null && command -v apt-get >/dev/null; then
  have=$(dpkg-query -W -f='${{db:Status-Status}} ${{Package}}, ${{Provides}}\\n' \\
    | sed -n 's/^installed //p' | tr ',' '\\n' | sed 's/^ *//; s/[ (:].*//')
else
  echo "not Debian: it has no apt-get"; exit 3
fi
for p in {" ".join(names)}; do
  printf '%s\\n' "$have" | grep -qxF -e "$p" || need="$need $p"
done
command -v uv >/dev/null && uv="" || uv=" uv"
[ -n "$need$uv" ] || {{ echo ready; exit 0; }}
[ "$(id -u)" = 0 ] || {{ echo "the login is not root and$need$uv is missing"; exit 4; }}
[ -z "$uv" ] || command -v curl >/dev/null || need="$need curl"
if [ -n "$need" ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt="apt-get -o DPkg::Lock::Timeout=120"
  # a machine's other apt sources may be broken: the install decides, not the update
  log=$( {{ $apt update -qq; $apt install -y -qq --no-install-recommends $need; }} 2>&1 ) \\
    || {{ echo "apt-get failed:$(printf '%s' "$log" | tail -3 | tr '\\n' ' ')"; exit 5; }}
fi
if [ -n "$uv" ]; then
  {system.UV_INSTALL.replace(chr(10), chr(10) + "  ")} \\
    || {{ echo "uv {system.UV} did not install"; exit 6; }}
fi
echo "ready$need$uv"
"""


def mac_problem(c: Ctx, names: tuple[str, ...]) -> str | None:
    """What this Mac lacks, as the command that adds it; a name nobody mapped is a warning."""
    strange = [n for n in names if n not in BREW and n not in ON_EVERY_MAC]
    if strange:
        say(
            f"{c.name}: warning: cannot tell whether this Mac has {', '.join(strange)} "
            "(host.system names Debian packages)"
        )
    tests = [
        f"{{ {BREW[n][1]}; }} >/dev/null 2>&1 || echo {BREW[n][0]}" for n in names if n in BREW
    ]
    if not tests:
        return None
    rc, out = c.sh("; ".join(tests) + "; echo checked", 30)
    lacks = out.split()
    if rc != 0 or not lacks or lacks.pop() != "checked":
        return f"cannot check its system packages ({rc})"
    if not lacks:
        return None
    return (
        f"it lacks system packages the job needs: `brew install {' '.join(lacks)}`, with "
        "Homebrew's bin folder in the host entry's `path`"
    )


def ensure(c: Ctx) -> None:
    """Before the uploads: the job's system packages are on the machine, or the run is refused."""
    names = system.packages(c.job)
    if not names or in_an_image(c.conf):
        return
    if c.conf.is_local:
        if lack := mac_problem(c, names):
            die(f"{c.name} does not start on {c.host}: {lack}")
        return
    rc, out = c.sh(debian_script(names), INSTALL_S)
    said = (out.strip().splitlines() or ["no answer"])[-1]
    if rc != 0 or not said.startswith("ready"):
        die(
            f"{c.name} does not start on {c.host}: it needs the system packages "
            f"{', '.join(names)} ({rc}: {said[-300:]})"
        )
    if added := said.removeprefix("ready").strip():
        say(f"installed on {c.host}: {added}")
