"""Safe delete on a host: `vibes-scheduler host rm` and the storage doctor's `--fix` (ticket
261215, docs/storage.md#safe-delete-host-rm).

A folder goes only when it is inside the repo's folders on the host, nothing under the host root
links into it (retention's guard: a product lives there), and, with `--replica-of`, rsync finds
nothing that exists only on the host. Each deletion is a dated line in
`<root>/cleanup-<date>.txt` on the host (what, size, why); after a pass, broken links that were
not broken before are a warning.
"""

from __future__ import annotations

import posixpath
import shlex
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

from . import holds, local_host, processes
from .links import blocked, links_under
from .log import die, say
from .repo import Host
from .retention import SAFE_PATH, broken_links
from .ssh import Session

CHUNK = 200  # paths per ssh call when deleting


@dataclass(frozen=True)
class Target:
    path: str
    why: str
    bytes: int | None = None  # known (a prune plan) or measured before deleting
    replica_of: Path | None = None


def allowed_roots(conf: Host) -> list[str]:
    roots = [conf.root.rstrip("/")]
    if conf.assets_home:
        roots.append(conf.assets_home.rstrip("/"))
    return roots


def refusal(conf: Host, path: str) -> str | None:
    """Why `path` may not be deleted on this host by policy, or None."""
    if not path.startswith("/") or not SAFE_PATH.match(path):
        return "not a plain absolute path"
    norm = posixpath.normpath(path)
    if norm != path.rstrip("/") or "/../" in path + "/":
        return "not a normalized path"
    roots = allowed_roots(conf)
    if norm in roots:
        return "is the repo's folder itself"
    if not any(norm.startswith(r + "/") for r in roots):
        return f"outside the repo's folders on the host ({', '.join(roots)})"
    if conf.is_local and not any(local_host.inside(norm, r) for r in roots):
        return f"reached through a link that leaves {conf.root}"
    return None


def resolve(conf: Host, path: str) -> str:
    """A host path: absolute as given, else under the host root."""
    return (
        path.rstrip("/") if path.startswith("/") else f"{conf.root.rstrip('/')}/{path.strip('/')}"
    )


def only_on_host(conf: Host, path: str, local: Path) -> list[str] | None:
    """Files under `path` on the host that `local` lacks (rsync dry run, nothing copied); None
    when rsync failed."""
    argv = [
        "rsync", "-rn", "--ignore-existing", "--out-format=%n",
        "-e", conf.rsync_shell, f"{conf.ssh}:{path}/", f"{local}/",
    ]  # fmt: skip
    done = processes.runner.run(argv, capture_output=True, text=True, check=False)
    if done.returncode != 0:
        return None
    return [x for x in (done.stdout or "").splitlines() if x and not x.endswith("/")]


def measure(sess: Session, paths: Sequence[str]) -> dict[str, int | None]:
    """Bytes of each path on the host (`du -sk`); None for a path that does not exist."""
    sizes: dict[str, int | None] = dict.fromkeys(paths)
    for i in range(0, len(paths), CHUNK):
        part = " ".join(shlex.quote(p) for p in paths[i : i + CHUNK])
        rc, out = sess.run(f'for p in {part}; do [ -e "$p" ] && du -sk "$p"; done; true', 600)
        for line in out.splitlines() if rc == 0 else []:
            kib, _, p = line.partition("\t")
            if p in sizes and kib.isdigit():
                sizes[p] = int(kib) * 1024
    return sizes


def freed_bytes(sess: Session, paths: Sequence[str]) -> int | None:
    """What deleting `paths` together frees: a file also linked from outside them (a venv
    hard-linked from the uv cache) frees nothing. None where `find -printf` is missing."""
    quoted = " ".join(shlex.quote(p) for p in paths)
    script = (
        f"find {quoted} ! -type d -printf '%D:%i %n %b\\n' 2>/dev/null | "
        "awk '{c[$1]++; n[$1]=$2; b[$1]=$3} END {for (k in c) if (c[k] >= n[k]) f += b[k]; "
        'if (NR) printf "freed %.0f\\n", f * 512}\''
    )
    rc, out = sess.run(script, 600)
    found = out.split()
    return int(found[1]) if rc == 0 and found[:1] == ["freed"] else None


def gib(n: float | None) -> str:
    return "?" if n is None else f"{n / 2**30:.1f} GiB"


def safe_delete(
    sess: Session,
    conf: Host,
    targets: Sequence[Target],
    dry_run: bool = False,
    who: str = "host rm",
    force: bool = False,
) -> tuple[int, int]:
    """Delete each target that passes the guards; (deleted or would be, refused). A held run
    (`holds`) stays unless `force`."""
    if conf.is_colab:
        die("a Colab VM is thrown away with its session: nothing to delete there")
    ok: list[Target] = []
    refused = 0
    for t in targets:
        why = refusal(conf, t.path)
        if why:
            say(f"refused: {t.path}: {why}")
            refused += 1
        else:
            ok.append(t)
    if not ok:
        return 0, refused
    links = links_under(sess, conf.host_root)
    if links is None:
        say(f"refused all: cannot list the links under {conf.host_root} on {conf.name}")
        return 0, refused + len(ok)
    held = holds.read(sess, conf.host_root)
    if held is None:
        say(f"refused all: cannot read the holds under {conf.host_root} on {conf.name}")
        return 0, refused + len(ok)
    unknown = [t.path for t in ok if t.bytes is None]
    sizes = measure(sess, unknown) if unknown else {}
    before = set(broken_links(sess, conf.root, conf.uv_cache_dir)) if not dry_run else set()
    go: list[tuple[Target, int]] = []
    for t in ok:
        size = t.bytes if t.bytes is not None else sizes.get(t.path)
        proof = ""
        hold = None if force else next((h for h in held if h.covers(t.path)), None)
        if hold:
            say(f"refused: {t.path}: {hold.line()}")
            refused += 1
            continue
        if size is None:
            say(f"refused: {t.path}: not found on {conf.name}")
        elif t.replica_of is not None:
            missing = only_on_host(conf, t.path, t.replica_of)
            if missing is None:
                say(f"refused: {t.path}: rsync could not compare it with {t.replica_of}")
            elif missing:
                more = f" (+{len(missing) - 5} more)" if len(missing) > 5 else ""
                say(f"refused: {t.path}: {len(missing)} file(s) only on the host, not in "
                    f"{t.replica_of}: {', '.join(missing[:5])}{more}")  # fmt: skip
            else:
                proof = f"; replica of {t.replica_of} (rsync --ignore-existing: nothing only here)"
        if size is None or (t.replica_of is not None and not proof):
            refused += 1
            continue
        go.append((Target(t.path, t.why + proof, size), size))
    stay = blocked(links, [t.path for t, _ in go])  # last: a folder refused above keeps its links
    for path, into in stay.items():
        shown = ", ".join(into[:5]) + (f" (+{len(into) - 5} more)" if len(into) > 5 else "")
        say(f"refused: {path}: a product lives here: move it to its record or an asset, "
            f"then repoint: {shown}")  # fmt: skip
    refused += len(stay)
    go = [(t, size) for t, size in go if t.path not in stay]
    freed = freed_bytes(sess, [t.path for t, _ in go]) if go else None
    if go:  # the real figure first: a folder's own size counts the links it shares
        verb = "dry run: would delete" if dry_run else "deleting"
        real = "" if freed is None else f", freeing {gib(freed)} (hard links counted once)"
        say(f"{verb} {len(go)} folder(s){real}")
    for t, size in go:
        verb = "would remove" if dry_run else "removing"
        say(f"{verb} {t.path} ({gib(size)} by du, shared links included): {t.why}")
    if dry_run or not go:
        return len(go), refused
    log = f"{conf.root.rstrip('/')}/cleanup-{time.strftime('%Y-%m-%d')}.txt"
    stamp = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    failed = 0
    for i in range(0, len(go), CHUNK):
        lines = []
        for t, size in go[i : i + CHUNK]:
            line = f"{stamp} removed {t.path} ({gib(size)}) by vibes-scheduler {who}: {t.why}"
            p = shlex.quote(t.path)
            # a run may leave read-only folders, which `rm -rf` cannot empty until they are writable
            lines.append(
                f"find {p} -type d ! -perm -u+rwx -exec chmod u+rwx {{}} \\; 2>/dev/null; "
                f"rm -rf -- {p} && printf '%s\\n' {shlex.quote(line)} "
                f">> {shlex.quote(log)} || echo FAILED {p}"
            )
        rc, out = sess.run("; ".join(lines), 3600)
        for line in out.splitlines():
            if line.startswith("FAILED"):
                failed += 1
                say(f"WARNING: could not remove {line.removeprefix('FAILED ')}")
    real = "" if freed is None else f" ({gib(freed)} freed)"
    left = f", {failed} left (see above)" if failed else ""
    say(f"{len(go) - failed} folder(s) removed{real}{left}, {refused} refused; logged in {log}")
    after = broken_links(sess, conf.root, conf.uv_cache_dir)
    new = [x for x in after if x not in before]
    if new:
        more = f" (+{len(new) - 20} more)" if len(new) > 20 else ""
        say(
            f"WARNING: {len(new)} new broken link(s) under {conf.root}: {', '.join(new[:20])}{more}"
        )
    return len(go) - failed, refused + failed


def host_rm(
    sess: Session,
    conf: Host,
    paths: Sequence[str],
    replica_of: Path | None = None,
    why: str | None = None,
    dry_run: bool = False,
    force: bool = False,
) -> int:
    """`vibes-scheduler host rm`: one replica folder for one path, else `<replica_of>/<name>`
    for each. Exit 1 when anything was refused."""
    if replica_of is not None and not replica_of.is_dir():
        die(f"--replica-of {replica_of}: not a local folder")
    if replica_of is not None and conf.is_local:
        die(f"{conf.name} is this machine: --replica-of compares a host with it")
    targets = []
    for p in paths:
        full = resolve(conf, p)
        local = None
        if replica_of is not None:
            local = replica_of if len(paths) == 1 else replica_of / posixpath.basename(full)
        targets.append(Target(full, why or "asked for by hand", None, local))
    _, refused = safe_delete(sess, conf, targets, dry_run, force=force)
    return 1 if refused else 0
