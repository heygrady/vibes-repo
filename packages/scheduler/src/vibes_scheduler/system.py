"""`host.system`: the Debian packages a job needs beside its Python environment (docs/spec.md,
"System packages"). A job names them once and each host meets them its own way (system_host.py): a
host with containers builds an image from the list, a Debian machine installs what is missing, a Mac
is only checked. This module is the list: its rules, its image, and which Containerfile it replaces.
"""

from __future__ import annotations

import hashlib
import re
import shlex
from typing import Any

BASE = "docker.io/library/ubuntu:24.04"
UV = "0.13.7"  # the one uv every machine gets when it has none
UV_IMAGE = f"ghcr.io/astral-sh/uv:{UV}"
# Every image and machine has these: without them no download inside a job is trusted.
ALWAYS = ("ca-certificates",)
# Debian's rule for a package name (Policy 5.6.7), less the ones ending in `-`: apt-get reads
# `install libc6-` as "remove libc6".
NAME = re.compile(r"[a-z0-9][a-z0-9+.-]*[a-z0-9+.]")
INSTALL_FLAGS = {"-y", "-q", "-qq", "--yes", "--no-install-recommends"}

# As root, only when there is no uv; needs curl. /usr/local/bin is on every PATH.
UV_INSTALL = (
    f"command -v uv >/dev/null || curl -LsSf https://astral.sh/uv/{UV}/install.sh "
    "| env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh >/dev/null 2>&1\n"
    "command -v uv >/dev/null"
)


def problem(want: dict[str, Any]) -> str | None:
    """Why the job's `host.system` is malformed, or None."""
    asked = want.get("system")
    if asked is None:
        return None
    if not isinstance(asked, list) or not asked:
        return f"host.system is a list of Debian package names, at least one; got {asked!r}"
    bad = [n for n in asked if not isinstance(n, str) or not NAME.fullmatch(n)]
    if bad:
        return (
            f"host.system: {', '.join(map(repr, bad))} is not a Debian package name (lower-case "
            "letters, digits, + . and -, no version)"
        )
    if want.get("container"):
        return "host.system and host.container are two ways to say one thing: keep `system`"
    return None


def packages(job: dict[str, Any]) -> tuple[str, ...]:
    """The packages to provide, sorted, `ALWAYS` among them; empty without `host.system`. Every
    name that reaches a shell or an image comes from here, so a bad one raises ValueError."""
    want = job.get("host") or {}
    if bad := problem(want):
        raise ValueError(bad)
    asked = want.get("system")
    return tuple(sorted({*asked, *ALWAYS})) if asked else ()


def containerfile(names: tuple[str, ...]) -> bytes:
    return f"""# Made by vibes-scheduler from the job's host.system
FROM {BASE}
RUN apt-get update -qq \\
    && apt-get install -y -qq --no-install-recommends {" ".join(names)} \\
    && rm -rf /var/lib/apt/lists/*
COPY --from={UV_IMAGE} /uv /uvx /usr/local/bin/
""".encode()


def image(prefix: str, name: str, content: bytes) -> str:
    """The tag of an image built once on a host: a changed Containerfile is a new image."""
    return f"localhost/{prefix}-{name}:{hashlib.sha256(content).hexdigest()[:12]}"


def replaces(text: str) -> list[str] | None:
    """The `host.system` list that does all a Containerfile does, in the file's order; None when the
    file does anything a list does not (another base or uv, a download, a setting)."""
    lines = [x for x in text.splitlines() if x.strip() and not x.lstrip().startswith("#")]
    steps = re.sub(r"\\[ \t]*\n", " ", "\n".join(lines)).splitlines()
    names: list[str] = []
    for n, step in enumerate(steps):
        try:
            words = shlex.split(step)
        except ValueError:
            return None
        verb, args = words[0].upper(), words[1:]
        if verb == "FROM" and n == 0 and args in ([BASE], [BASE.rsplit("/", 1)[1]]):
            continue
        if verb == "COPY" and args == [f"--from={UV_IMAGE}", "/uv", "/uvx", "/usr/local/bin/"]:
            continue
        found = _apt_only(args) if n and verb == "RUN" else None
        if found is None:
            return None
        names += found
    return list(dict.fromkeys(names)) or None


def _apt_only(words: list[str]) -> list[str] | None:
    """What a RUN installs, when it only installs packages and tidies apt's lists; else None."""
    names: list[str] = []
    for command in " ".join(words).split(" && "):
        part = command.split()
        if part == ["rm", "-rf", "/var/lib/apt/lists/*"] or part == ["apt-get", "clean"]:
            continue
        flags = {w for w in part[2:] if w.startswith("-")}
        wanted = [w for w in part[2:] if not w.startswith("-")]
        if part[:2] == ["apt-get", "update"] and not wanted and flags <= {"-q", "-qq"}:
            continue
        # without --no-install-recommends the file's image holds more than the list says
        plain = flags <= INSTALL_FLAGS and "--no-install-recommends" in flags
        if part[:2] != ["apt-get", "install"] or not plain or not all(map(NAME.fullmatch, wanted)):
            return None
        names += wanted
    return names
