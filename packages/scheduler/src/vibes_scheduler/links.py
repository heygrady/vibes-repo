"""Symlinks under a host root, and which of them reach into a folder about to be deleted.

A product lives where something links to it, so such a folder stays. A link counts whether its
target is written absolute or relative, and whether it reaches the folder directly or through
another link: both the written target and the resolved one are compared.
"""

from __future__ import annotations

import posixpath
import shlex
from collections.abc import Sequence

from .ssh import Session

ROOT = "ROOT"  # the first line: the root's own resolved path


def links_under(sess: Session, root: str) -> list[tuple[str, str]] | None:
    """`(link, target)` for every symlink under `root`, a row for the written target made
    absolute and one more where resolving it ends elsewhere; None when the host could not
    answer."""
    top = shlex.quote(root)
    script = (
        f'printf "{ROOT}\\t%s\\n" "$(readlink -f {top})"; '
        f"find {top} -type l -exec sh -c "
        '\'for l do printf "%s\\t%s\\t%s\\n" "$l" "$(readlink "$l")" "$(readlink -f "$l")"; '
        "done' sh {} + 2>/dev/null; true"
    )
    rc, out = sess.run(script, 600)
    if rc != 0:
        return None
    links: list[tuple[str, str]] = []
    real_root = ""
    for line in out.splitlines():
        parts = line.split("\t")
        if parts[0] == ROOT:
            real_root = parts[1].rstrip("/")
            continue
        if len(parts) < 2 or not parts[1]:
            continue
        link, written = parts[0], parts[1]
        found = [posixpath.normpath(posixpath.join(posixpath.dirname(link), written))]
        resolved = parts[2] if len(parts) > 2 else ""
        if real_root and resolved.startswith(real_root + "/"):
            resolved = root.rstrip("/") + resolved[len(real_root) :]  # back to the asked spelling
        if resolved and resolved != found[0]:
            found.append(resolved)
        links += [(link, target) for target in found]
    return links


def inbound(links: Sequence[tuple[str, str]], path: str) -> list[str]:
    """Links from outside `path` whose target is `path` or inside it."""
    inside = path.rstrip("/") + "/"
    hits = (
        link
        for link, target in links
        if not link.startswith(inside) and (target == path or target.startswith(inside))
    )
    return list(dict.fromkeys(hits))


def blocked(links: Sequence[tuple[str, str]], paths: Sequence[str]) -> dict[str, list[str]]:
    """Of folders to delete together, the ones that must stay, each with the links that hold it.
    A link from another folder that goes too does not count; one that stays keeps what it links
    to."""
    held: dict[str, list[str]] = {}
    while True:
        going = [p for p in paths if p not in held]
        inside = tuple(p.rstrip("/") + "/" for p in going)
        found = {
            p: hits
            for p in going
            if (hits := [link for link in inbound(links, p) if not link.startswith(inside)])
        }
        if not found:
            return held
        held |= found


def linked_into(sess: Session, root: str, folder: str) -> list[str] | None:
    """The links under `root` that reach into `folder`; None when the host could not answer:
    then the folder is kept."""
    links = links_under(sess, root)
    return None if links is None else inbound(links, folder)
