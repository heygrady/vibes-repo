"""Assets on a host by name and version: manifest, push, verify, status (the repo's registry).

The archive is the record. A **manifest** (`MANIFEST.sha256`, `sha256  size  path` per line,
sorted) is built once per version from the archive copy and kept under `<manifests>/<name>/
<version>/` (an asset whose `source` holds `${VERSION}` keeps its own beside the snapshot). An
asset with no version of its own is named by the first 12 hex of its manifest's sha256. A
**replica** is `<home>/<name>/<version>/` on the host: `push` fills `<version>.partial/` (seeded
with hard links from a hand-made copy named by `seed` the first time, so only differences cross
the network), then a Slurm CPU job checks every file against the manifest and that nothing else is
there; only then is it renamed to `<version>/`, made read-only and marked `VERIFIED`.

Registry fields (`assets.json`; docs/assets.md): top level `home` (on the host), `manifests` (repo
relative), `exclude` globs, `assets`; per asset `source` (repo relative; `${VERSION}` and
`${FAMILY}` placeholders), `include` (top-level folder globs), `seed`, `sqlite` (a file pushed by
changed pages), `layout: "family"` with `familyStrip` (a regex removed from the version to name
the folder above it), plus free-form `owner`, `kind`, `readers`, `note`.
"""

from __future__ import annotations

import fnmatch
import hashlib
import json
import re
import shlex
import shutil
import sys
import time
from pathlib import Path
from typing import Any, NoReturn

from . import processes
from .repo import Repo
from .ssh import Remote

MANIFEST = "MANIFEST.sha256"


def die(msg: str) -> NoReturn:
    sys.exit(f"[assets] {msg}")


def registry(repo: Repo) -> dict[str, Any]:
    if not repo.assets_file:
        die("scheduler.json has no `assets` registry")
    return json.loads(repo.assets_file.read_text())


def asset(repo: Repo, name: str) -> dict[str, Any]:
    reg = registry(repo)
    if name not in reg["assets"]:
        die(f"unknown asset {name!r}; the registry lists {sorted(reg['assets'])}")
    return reg["assets"][name]


def source_dir(repo: Repo, name: str, version: str | None) -> Path:
    spec = asset(repo, name)
    raw = spec["source"]
    layout = spec.get("layout")
    if layout in ("family", "layer-package"):  # <source>/<family>/<version>
        if not version:
            die(f"{name} is laid out by family: pass --version <build id>")
        # "layer-package" is football-scans' old name for this layout (its `-r<N>` builds); remove
        # with the old assets.py, when its registry says `family`
        default = r"-r\d+$" if layout == "layer-package" else "$^"
        family = re.sub(str(spec.get("familyStrip", default)), "", version)
        return repo.root / raw / family / version
    if "${VERSION}" in raw:
        if not version:
            die(f"{name} is versioned by folder: pass --version")
        raw = raw.replace("${VERSION}", version)
    return repo.root / raw


def replica_path(home: str, name: str, version: str) -> str:
    return f"{home}/{name}/{version}"


def files(root: Path, exclude: list[str], include: list[str] | None = None) -> list[Path]:
    """Every file under root (symlinked folders followed), minus excluded names, sorted. With
    INCLUDE (an asset's `include`: globs over the top-level folder names), only files under
    folders that match."""
    out = [
        p
        for p in root.rglob("*")
        if p.is_file()
        and not any(fnmatch.fnmatch(p.name, x) for x in exclude)
        and (not include or any(fnmatch.fnmatch(p.relative_to(root).parts[0], g) for g in include))
    ]
    return sorted(out, key=lambda p: p.relative_to(root).as_posix())


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 22), b""):
            h.update(chunk)
    return h.hexdigest()


def build_manifest(
    root: Path,
    exclude: list[str],
    skip: tuple[str, ...] = (MANIFEST,),
    include: list[str] | None = None,
) -> str:
    lines = []
    found = [p for p in files(root, exclude, include) if p.name not in skip]
    for i, p in enumerate(found, 1):
        rel = p.relative_to(root).as_posix()
        lines.append(f"{sha256(p)}  {p.stat().st_size}  {rel}\n")
        if i % 100 == 0:
            print(f"[assets] hashed {i}/{len(found)}", file=sys.stderr, flush=True)
    return "".join(lines)


def digest_version(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()[:12]


def manifest_path(repo: Repo, name: str, version: str) -> Path:
    if "${VERSION}" in asset(repo, name)["source"]:
        return source_dir(repo, name, version) / MANIFEST
    return repo.root / registry(repo)["manifests"] / name / version / MANIFEST


def make_manifest(repo: Repo, name: str, version: str | None) -> Path | None:
    """Build and keep the manifest of an asset's archive copy; returns its path (None when a
    snapshot already holds its own)."""
    root = source_dir(repo, name, version)
    if "${VERSION}" in asset(repo, name)["source"] and (root / MANIFEST).exists():
        print(f"[assets] {name}@{version}: manifest already beside the snapshot")
        return None
    text = build_manifest(root, registry(repo)["exclude"], include=asset(repo, name).get("include"))
    version = version or digest_version(text)
    path = manifest_path(repo, name, version)
    if path.exists() and path.read_text() != text:
        die(f"{path} exists with other content: the source changed under a version")
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(text)
    tmp.rename(path)
    total = sum(int(line.split("  ")[1]) for line in text.splitlines())
    print(f"[assets] {name}@{version}: {len(text.splitlines())} files, {total / 1e9:.2f} GB; "
          f"manifest {path}")  # fmt: skip
    return path


def ssh(remote: Remote, command: str, timeout: float = 600, data: bytes | None = None) -> str:
    out = processes.runner.run(
        remote.argv(command), input=data, capture_output=True, timeout=timeout
    )
    if out.returncode != 0:
        die(f"remote command failed ({out.returncode}): {out.stderr.decode()[-400:]}")
    return out.stdout.decode()


def verify_script(dest: str, partial: str) -> str:
    """The host-side check, run as a Slurm job (directly on a detached host): every manifest
    line matches, nothing extra."""
    q = shlex.quote
    return f"""#!/bin/bash
set -euo pipefail
cd {q(partial)}
sed -E 's/^([0-9a-f]{{64}})  [0-9]+  /\\1  /' {MANIFEST} | sha256sum --quiet --strict -c -
find . -type f ! -name {MANIFEST} | sed 's|^\\./||' | LC_ALL=C sort > ../.found.$$
sed -E 's/^[0-9a-f]{{64}}  [0-9]+  //' {MANIFEST} | LC_ALL=C sort | diff - ../.found.$$
rm -f ../.found.$$
date -u +%FT%TZ > VERIFIED
find . -type f -exec chmod a-w {{}} +
cd .. && mv {q(partial)} {q(dest)}
echo verified
"""


def sync_sqlite(
    remote: Remote, conf: Any, home: str, name: str, from_version: str, local: Path,
    partial: str, filename: str,
) -> None:  # fmt: skip
    """Changed pages: the old replica's file copied on the host (reflink when the filesystem
    has it), then `sqlite3_rsync` local -> host over ssh. Prints the tool's own byte stats."""
    q = shlex.quote
    old = f"{replica_path(home, name, from_version)}/{filename}"
    exe = conf.raw["sqlite3_rsync"]  # an absolute host path: sqlite3_rsync expands `~` locally
    if conf.port:
        die(f"sqlite3_rsync takes no ssh port: name {conf.name} by an ssh config alias instead")
    ssh(
        remote,
        f"test -f {q(old)} && test -f {q(old.rsplit('/', 1)[0])}/VERIFIED || exit 1; "
        f"df -k {q(home)} | tail -1; "
        f"cp --reflink=auto {q(old)} {q(partial)}/{filename} && chmod u+w {q(partial)}/{filename}",
        timeout=3600,
    )
    mine = shutil.which("sqlite3_rsync") or str(Path.home() / ".local/bin/sqlite3_rsync")
    cmd = [mine, "-v", str(local), f"{conf.ssh}:{partial}/{filename}", "--exe", exe]
    started = time.time()
    print(f"[assets] {' '.join(cmd)}", flush=True)
    if processes.runner.run(cmd).returncode != 0:
        die("sqlite3_rsync failed; the partial is kept, rerun to continue")
    print(f"[assets] changed pages sent in {time.time() - started:.0f} s", flush=True)


def push(
    repo: Repo, name: str, version: str, host: str | None = None,
    from_version: str | None = None, remote: Remote | None = None,
) -> None:  # fmt: skip
    reg, spec, conf = registry(repo), asset(repo, name), repo.host(host)
    if conf.is_local:
        die(f"{conf.name} is this machine: `assets fetch` takes a version from Drive")
    remote = remote or conf.remote()
    mpath = manifest_path(repo, name, version)
    if not mpath.exists():
        die(f"no manifest for {name}@{version}: run `vibes-scheduler assets manifest` first")
    home = conf.asset_home(reg["home"])
    dest = replica_path(home, name, version)
    partial = dest + ".partial"
    q = shlex.quote
    if ssh(remote, f"test -f {q(dest)}/VERIFIED && echo yes || true").strip() == "yes":
        print(f"[assets] {name}@{version} is already verified on the host: {dest}")
        return
    seed = spec.get("seed")
    if seed:  # the first push adopts the hand-made copy by hard links (no space, no transfer)
        ssh(
            remote,
            f'mkdir -p {q(partial)} && if [ -z "$(ls -A {q(partial)})" ] && [ -d {q(seed)} ]; '
            f"then cp -al {q(seed)}/. {q(partial)}/; fi",
        )
    else:
        ssh(remote, f"mkdir -p {q(partial)}")
    src = source_dir(repo, name, version)
    sqlite_file = spec.get("sqlite") if from_version else None
    if from_version and not sqlite_file:
        die(f"{name} has no `sqlite` file in the registry: push it whole")
    excludes = [f"--exclude={x}" for x in reg["exclude"]]
    if sqlite_file:  # sent below, by changed pages
        excludes.append(f"--exclude=/{sqlite_file}")
    if spec.get("include"):  # only these top-level folders, whole
        excludes = [*excludes, *[f"--include={g}/***" for g in spec["include"]], "--exclude=/*"]
    started = time.time()
    rsync = [
        "rsync", "-rtL", "--delete", "--delete-excluded", "--partial", "--stats",
        "-e", conf.rsync_shell, *excludes, f"--exclude={MANIFEST}",
        f"{src}/", f"{conf.ssh}:{partial}/",
    ]  # fmt: skip
    print(f"[assets] rsync {src} -> {partial}", flush=True)
    if processes.runner.run(rsync).returncode != 0:
        die("rsync failed; rerun to continue")
    if sqlite_file and from_version:
        sync_sqlite(remote, conf, home, name, from_version, src / sqlite_file, partial, sqlite_file)
    ssh(remote, f"cat > {q(partial)}/{MANIFEST}", data=mpath.read_bytes())
    ssh(remote, f"cat > {q(partial)}.verify.sh", data=verify_script(dest, partial).encode())
    run = (  # no Slurm on a detached host: the check runs in the ssh session
        f"timeout 90m bash {q(partial)}.verify.sh > {q(partial)}.verify.out 2>&1"
        if conf.is_detached
        else "sbatch --wait --parsable "
        f"--job-name=asset-verify-{name} -c 2 --mem=2G --time=90 "
        f"--output={q(partial)}.verify.out {q(partial)}.verify.sh"
    )
    out = ssh(
        remote,
        f"export PATH={':'.join(conf.path)}:$PATH; cd {q(home)} && {run}; "
        f"cat {q(partial)}.verify.out",
        timeout=7200,
    )
    if "verified" not in out:
        die(f"verify failed; {partial} kept for a rerun:\n{out[-1500:]}")
    ssh(remote, f"rm -f {q(partial)}.verify.sh {q(partial)}.verify.out")
    print(f"[assets] {name}@{version} verified on the host ({time.time() - started:.0f} s)")


def status(repo: Repo, host: str | None = None, remote: Remote | None = None) -> str:
    conf = repo.host(host)
    home = shlex.quote(conf.asset_home(registry(repo)["home"]))
    out = ssh(
        remote or conf.remote(),
        f"mkdir -p {home}; cd {home}; for d in */*/; do d=${{d%/}}; "
        '[ -d "$d" ] || continue; v=unverified; '
        '[ -f "$d/VERIFIED" ] && v="verified $(cat $d/VERIFIED)"; '
        f'echo "$d: $v, $(du -sh "$d" | cut -f1)"; done',
    )
    return out or "(no replicas)"


def prune(
    repo: Repo,
    keep: int = 2,
    host: str | None = None,
    dry_run: bool = False,
    remote: Remote | None = None,
) -> str:
    """Keep the newest `keep` verified versions per asset name under `<home>` (default 2:
    current + previous) and remove older verified versions. Unverified/partial folders are left
    alone."""
    if keep < 1:
        die("--keep must be at least 1")
    conf = repo.host(host)
    home = conf.asset_home(registry(repo)["home"])
    q_home = shlex.quote(home)
    rem = remote or conf.remote()
    listing = ssh(
        rem,
        f"mkdir -p {q_home}; cd {q_home}; for d in */*/; do d=${{d%/}}; "
        '[ -f "$d/VERIFIED" ] || continue; '
        'echo "$(cat "$d/VERIFIED" | head -1) $d"; done',
    )
    by_asset: dict[str, list[tuple[str, str]]] = {}
    for line in listing.splitlines():
        parts = line.strip().split(None, 1)
        if len(parts) != 2 or "/" not in parts[1]:
            continue
        ts, rel = parts
        asset_name = rel.split("/", 1)[0]
        by_asset.setdefault(asset_name, []).append((ts, rel))
    lines: list[str] = []
    removed = 0
    for _asset_name, items in sorted(by_asset.items()):
        ordered = sorted(items, key=lambda x: (x[0], x[1]), reverse=True)
        for _ts, rel in ordered[keep:]:
            full = f"{home}/{rel}"
            verb = "would remove" if dry_run else "removing"
            lines.append(f"{verb} {full}")
            if not dry_run:
                ssh(rem, f"chmod -R u+w -- {shlex.quote(full)} && rm -rf -- {shlex.quote(full)}")
            removed += 1
    lines.append(
        f"assets prune ({'dry-run' if dry_run else 'applied'}): {removed} old replica(s) "
        f"{'would be ' if dry_run else ''}removed (keeping newest {keep} per asset on {conf.name})"
    )
    return "\n".join(lines)
