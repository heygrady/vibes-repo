"""Uploads to the host: tar for small files, sha256-checked parallel parts for big ones.

An upload spec (`uploads[]` in a job file): `paths` (relative to `root`, default the repo root),
`dest` (on the host), `exclude` globs, `optional` paths that may be missing, `verify` files whose
sha256 is checked after, `chunk_mb` (default 256: a file this big goes as parts) and `streams`
(parallel ssh connections for parts, default 6). A rerun with the same files and sizes is skipped
(a marker file in `dest`).
"""

from __future__ import annotations

import fnmatch
import hashlib
import os
import re
import shlex
import shutil
import subprocess
import tempfile
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from . import local_host, processes
from .log import die, say
from .ssh import LocalRemote, Session

CHUNK_MB = 256


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def expand_paths(
    root: Path, paths: list[str], excludes: list[str], optional: Iterable[str] = ()
) -> list[str]:
    """Files (relative to root) under the listed files and folders, minus any whose path has a
    part matching an `exclude` glob (e.g. `__pycache__`, `*.pyc`).

    No silent drops: a path that is empty, resolves to ROOT itself or leaves it, or is missing
    raises `ValueError` naming the path (and, for an unresolved `${VAR}`, the variable). The one
    way to leave a path out is the upload spec's `optional` list: a path listed there (spelled as
    in `paths`) may be missing and is then skipped, but an empty or root path is never allowed."""
    found: set[str] = set()
    opt = set(optional)
    top = root.resolve()
    for n, item in enumerate(paths):
        names = ", ".join(sorted(set(re.findall(r"\$\{([A-Za-z_]\w*)", item))))
        who = f" (job variable {names})" if names else f" (paths[{n}], a ${{VAR}} left empty?)"
        if not item.strip() or (root / item).resolve() == top:
            raise ValueError(f"upload path {item!r} is empty or is the whole root {root}{who}")
        if names and "${" in item:
            raise ValueError(f"upload path {item!r} has an unset job variable {names} (paths[{n}])")
        target = root / item
        if not target.exists():
            if item in opt:
                continue
            raise ValueError(
                f"upload path {item!r} does not exist under {root}{who}; "
                "list it in the spec's `optional` if the job can run without it"
            )
        for p in [target] if target.is_file() else target.rglob("*"):
            rel = p.relative_to(root)
            if p.is_file() and not any(
                fnmatch.fnmatch(part, x) for part in rel.parts for x in excludes
            ):
                found.add(str(rel))
    return sorted(found)


def chunk_ranges(size: int, chunk: int) -> list[tuple[int, int]]:
    return [(off, min(chunk, size - off)) for off in range(0, size, chunk)] or [(0, 0)]


def _range_digest(path: Path, offset: int, length: int) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        fh.seek(offset)
        left = length
        while left:
            block = fh.read(min(1 << 20, left))
            h.update(block)
            left -= len(block)
    return h.hexdigest()


def send_chunk(sess: Session, path: Path, offset: int, length: int, remote: str) -> None:
    """One byte range of `path` to `remote` over its own ssh stream, checked by sha256 and
    retried; a part already on the host with the same digest is kept (a rerun resumes)."""
    want = _range_digest(path, offset, length)
    check = f"sha256sum {shlex.quote(remote)} 2>/dev/null"
    if sess.run(check, 300)[1].split()[:1] == [want]:
        return
    for attempt in range(1, 4):
        proc = processes.runner.popen(
            sess.remote.argv(f"cat > {shlex.quote(remote)}"), stdin=subprocess.PIPE
        )
        assert proc.stdin
        try:
            with path.open("rb") as fh:
                fh.seek(offset)
                left = length
                while left:
                    block = fh.read(min(1 << 20, left))
                    proc.stdin.write(block)
                    left -= len(block)
            proc.stdin.close()
        except BrokenPipeError:
            pass
        proc.wait()
        if sess.run(check, 300)[1].split()[:1] == [want]:
            return
        say(f"part {remote} did not arrive whole (attempt {attempt} of 3)")
    die(f"upload of {path.name} bytes {offset}+{length} failed 3 times")


def upload_big(
    sess: Session, root: Path, rel: str, dest: str, parts_dir: str, streams: int, chunk: int
) -> None:
    """A large file as parallel byte-range parts, joined in order on the host (each part deleted
    as it is appended, so the host holds at most one extra copy)."""
    path = root / rel
    ranges = chunk_ranges(path.stat().st_size, chunk)
    parts = f"{parts_dir}/{hashlib.sha256(rel.encode()).hexdigest()[:12]}"
    sess.run(f"mkdir -p {shlex.quote(parts)}", check=True)
    say(f"upload {rel}: {len(ranges)} parts over {min(streams, len(ranges))} streams")
    with ThreadPoolExecutor(max_workers=max(1, streams)) as pool:
        jobs = [
            pool.submit(send_chunk, sess, path, off, n, f"{parts}/{i:05d}.part")
            for i, (off, n) in enumerate(ranges)
        ]
        for done, job in enumerate(as_completed(jobs), 1):
            job.result()
            if done % max(1, len(ranges) // 10) == 0 or done == len(ranges):
                say(f"upload {rel}: {done}/{len(ranges)} parts")
    out = shlex.quote(f"{dest}/{rel}")
    join = (
        f'set -e; mkdir -p "$(dirname {out})"; : > {out}.partial; '
        f'for p in {shlex.quote(parts)}/*.part; do cat "$p" >> {out}.partial; rm "$p"; done; '
        f"mv {out}.partial {out}; rmdir {shlex.quote(parts)}"
    )
    sess.run(join, 1800, check=True)


def _upload_tar(sess: Session, root: Path, files: list[str], dest: str) -> None:
    with tempfile.NamedTemporaryFile("w", suffix=".list", delete=False) as lst:
        lst.write("\n".join(files) + "\n")
    try:
        tar = processes.runner.popen(
            ["tar", "--no-xattrs", "-C", str(root), "-czf", "-", "-T", lst.name],
            stdout=subprocess.PIPE,
            env={**os.environ, "COPYFILE_DISABLE": "1"},
        )
        q = shlex.quote(dest)
        rc = processes.runner.run(
            sess.remote.argv(f"mkdir -p {q} && tar -C {q} -xzf -"), stdin=tar.stdout
        ).returncode
        tar.wait()
    finally:
        os.unlink(lst.name)
    if rc != 0 or tar.returncode != 0:
        die(f"upload of {dest} failed")


CLONE_MB = 8  # on this machine, a file this big is cloned, not copied


def _place_here(sess: Session, root: Path, files: list[str], dest: str) -> None:
    """An upload to this machine: big files as APFS clones, which take no disk, and the small
    rest copied. Across two disks a clone is a copy: that is said, and refused when it would
    leave less than the floor free."""
    folder = Path(dest)
    folder.mkdir(parents=True, exist_ok=True)
    sizes = {f: (root / f).stat().st_size for f in files}
    big = [f for f in files if sizes[f] >= CLONE_MB << 20]
    small = [f for f in files if f not in set(big)]
    cloned = [f for f in big if local_host.same_disk(root / f, folder)]
    copied = sum(sizes.values()) - sum(sizes[f] for f in cloned)
    if copied > 1 << 30:
        free = shutil.disk_usage(folder).free
        say(f"upload {dest}: {copied / 2**30:.1f} GiB is copied here and takes that much more disk")
        if free - copied < local_host.DISK_GIB * 2**30:
            die(
                f"copying {copied / 2**30:.1f} GiB would leave under {local_host.DISK_GIB:g} GiB "
                "free; read it from Drive (`drive.reads`) or put it on the run root's disk"
            )
    if small:
        _upload_tar(sess, root, small, dest)
    for f in big:
        local_host.clone(root / f, folder / f)
    if cloned:
        say(f"upload {dest}: {len(cloned)} big file(s) cloned in place, no extra disk")


def upload(sess: Session, repo_root: Path, run_dir: str, spec: dict[str, Any]) -> None:
    """Put the listed paths (relative to the spec's `root` under the repo) in `dest` on the host.
    Skipped when the host already holds a marker for the same file list and sizes."""
    root = repo_root / spec.get("root", ".")
    try:
        files = expand_paths(root, spec["paths"], spec.get("exclude", []), spec.get("optional", []))
    except ValueError as e:
        die(str(e))
    if not files:
        die(f"upload spec matched nothing: {spec['paths']}")
    digest = hashlib.sha256()
    for f in files:
        s = (root / f).stat()
        digest.update(f"{f}\0{s.st_size}\0{int(s.st_mtime)}\n".encode())
    marker = f"{spec['dest']}/.uploaded-{digest.hexdigest()[:16]}"
    if sess.run(f"test -f {shlex.quote(marker)}")[0] == 0:
        say(f"upload {spec['dest']}: already on the host ({len(files)} files)")
        return
    size = sum((root / f).stat().st_size for f in files)
    say(f"upload {len(files)} files ({size / 1e6:.1f} MB) -> {spec['dest']}")
    here = isinstance(sess.remote, LocalRemote)
    if here:
        _place_here(sess, root, files, spec["dest"])
    chunk = int(float(spec.get("chunk_mb", CHUNK_MB)) * (1 << 20))
    big = [f for f in files if (root / f).stat().st_size >= chunk]
    small = [f for f in files if f not in big]
    if small and not here:
        _upload_tar(sess, root, small, spec["dest"])
    max_streams = int(getattr(sess.remote, "max_streams", 6))
    streams = min(int(spec.get("streams", max_streams)), max_streams)
    for f in [] if here else big:
        parts_dir = f"{run_dir}/upload-parts"
        upload_big(sess, root, f, spec["dest"], parts_dir, streams, chunk)
    verify = [] if here else spec.get("verify", [])
    if verify:  # sha256, local against remote, over one connection
        paths = " ".join(shlex.quote(f"{spec['dest']}/{f}") for f in verify)
        _, out = sess.run(f"sha256sum {paths}", 1800)
        theirs = {line[66:]: line[:64] for line in out.splitlines()}
        for f in verify:
            if theirs.get(f"{spec['dest']}/{f}") != sha256_file(root / f):
                die(f"sha256 mismatch after upload: {f}")
    sess.run(f"touch {shlex.quote(marker)}", check=True)
