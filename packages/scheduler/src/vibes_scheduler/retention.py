"""Bulk retention: `clean --older-than 7d` across every run on a host.

A run is deleted only when it is finished (a DONE file), older than the age, not queued or
running in Slurm, and proven pulled: its run folder holds the PULLED marker a verified pull
wrote, or every output folder of the run is proven: its own PULLED marker matches its current
manifest, or the local session record covers it (its name, or all its page folders, synced).
Output folders come from the run's `OUTPUTS` file (`dir <path>` lines, written at launch) and
default to `<run>/out/*/`. A run whose `OUTPUTS` says `elsewhere: <why>` (its job declares no
outputs of its own, such as a queue chunk writing into a shared folder with its own puller) has
nothing to lose and is removable after the age. Every other run is listed with the reason and
left alone. Local copies are not read here (they need a job file; `clean JOB.json`
checks them).
"""

from __future__ import annotations

import re
import shlex
from collections.abc import Sequence
from dataclasses import dataclass

from .log import die, say
from .pull import PULLED, pulled_on_host
from .repo import Repo
from .spec import OUTPUTS_FILE
from .ssh import Remote, Session

UNITS = {"h": 60, "d": 1440, "w": 10080}
SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+$")


def parse_age(text: str) -> int:
    """`7d`, `36h` or `2w` as minutes."""
    m = re.fullmatch(r"(\d+)([hdw])", text.strip())
    if not m or int(m[1]) == 0:
        die(f"--older-than {text!r}: expected a count and h, d or w (for example 7d)")
    return int(m[1]) * UNITS[m[2]]


@dataclass(frozen=True)
class RunRow:
    name: str
    state: str  # active | unfinished | young | old
    marker: bool


def list_runs(sess: Session, root: str, path: Sequence[str], minutes: int) -> list[RunRow] | None:
    """Every run folder under `<root>/runs`, in one ssh call; None when the host (or its Slurm
    queue) could not be read. An unreadable queue never reads as "nothing is running"."""
    runs = shlex.quote(f"{root}/runs")
    script = (
        f"export PATH={':'.join(path)}:$PATH; cd {runs} || exit 3; "
        'q=$(squeue -h -o %i) || exit 4; q=" $(echo $q) "; '
        'for d in */; do n=${d%/}; [ -d "$n" ] || continue; j=$(cat "$n/SLURM_JOB" 2>/dev/null); '
        'if [ -n "$j" ]; then case "$q" in *" $j "*) echo "$n active -"; continue;; esac; fi; '
        f'm=none; [ -f "$n/{PULLED}" ] && m=marker; '
        'if [ ! -f "$n/DONE" ]; then echo "$n unfinished $m"; '
        f'elif [ -n "$(find "$n/DONE" -mmin +{minutes})" ]; then echo "$n old $m"; '
        'else echo "$n young $m"; fi; done'
    )
    rc, out = sess.run(script, 120)
    if rc != 0:
        return None
    rows = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) == 3:
            rows.append(RunRow(parts[0], parts[1], parts[2] == "marker"))
    return rows


def clean_old(
    repo: Repo,
    older_than: str,
    host: str | None = None,
    remote: Remote | None = None,
    dry_run: bool = False,
) -> int:
    """Delete finished, proven-pulled runs older than `older_than`; list what it cannot prove."""
    conf = repo.host(host)
    minutes = parse_age(older_than)
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or Remote(conf.ssh))
    rows = list_runs(probe, conf.root, conf.path, minutes)
    if rows is None:
        die(f"cannot read the runs or the Slurm queue on {conf.name}; nothing deleted")
    removable, unproven, kept = [], [], 0
    for row in rows:
        if not SAFE_NAME.match(row.name):
            unproven.append((row.name, "unusual folder name; left alone"))
        elif row.state == "active":
            kept += 1  # queued or running: not ours to judge
        elif row.state == "unfinished":
            unproven.append((row.name, "no DONE file (unfinished); left alone"))
        elif row.state == "young":
            kept += 1
        elif row.marker:
            removable.append(row.name)
        else:
            why = unproven_reason(repo, conf.name, probe, f"{conf.root}/runs/{row.name}", row.name)
            if why is None:
                removable.append(row.name)
            else:
                unproven.append((row.name, why))
    for name, why in unproven:
        say(f"not deleted: {name}: {why}")
    for name in removable:
        say(f"{'would remove' if dry_run else 'removing'} {conf.root}/runs/{name}")
        if not dry_run:
            probe.run(f"rm -rf -- {shlex.quote(f'{conf.root}/runs/{name}')}", 600)
    say(
        f"{len(removable)} run(s) {'would be ' if dry_run else ''}removed, "
        f"{len(unproven)} unproven or unfinished, {kept} young or active, on {conf.name}"
    )
    if unproven:
        say(
            f"action: {len(unproven)} unproven/unfinished run(s) skipped — "
            "run `vibes-scheduler pull JOB.json` to fetch outputs or `clean JOB.json --force`"
        )
    return 0


def clean_uv_cache(
    repo: Repo,
    host: str | None = None,
    remote: Remote | None = None,
    dry_run: bool = False,
) -> int:
    """Run `uv cache clean` on an idle host (0 active Slurm jobs)."""
    conf = repo.host(host)
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or Remote(conf.ssh))
    path = ":".join(conf.path)
    rc, active = probe.run(f"export PATH={path}:$PATH; squeue -h -o %i", 30)
    if rc != 0:
        die(f"cannot read the Slurm queue on {conf.name}; uv cache not cleaned")
    if active.strip():
        say(f"host {conf.name} has active Slurm jobs; skipping uv cache clean")
        return 0
    cache_env = f"UV_CACHE_DIR={shlex.quote(conf.uv_cache_dir)} " if conf.uv_cache_dir else ""
    cmd = f"export PATH={path}:$PATH; {cache_env}uv cache clean"
    if dry_run:
        say(f"would run on {conf.name}: {cache_env}uv cache clean")
        return 0
    rc, out = probe.run(cmd, 600)
    if rc != 0:
        die(f"uv cache clean failed on {conf.name}: {out.strip()[-300:]}")
    say(f"cleaned uv cache on {conf.name}: {out.strip().splitlines()[-1] if out.strip() else 'ok'}")
    return 0


SAFE_PATH = re.compile(r"^[A-Za-z0-9._/-]+$")


def output_folders(sess: Session, run_dir: str) -> dict[str, list[str]] | str | None:
    """The run's output folders on the host, each with its sub-folder names: read from its
    `OUTPUTS` file (default `<run>/out`). The string `elsewhere: <why>` when the run declares
    its outputs live elsewhere; None when the host could not answer."""
    q = shlex.quote(run_dir)
    script = (
        f"cd {q} || exit 3; "
        f"w=$(sed -n 's/^elsewhere: *//p' {OUTPUTS_FILE} 2>/dev/null | head -1); "
        '[ -n "$w" ] && { echo "elsewhere $w"; exit 0; }; '
        f'o=$(sed -n \'s/^dir //p\' {OUTPUTS_FILE} 2>/dev/null); [ -n "$o" ] || o="$PWD/out"; '
        'for o in $o; do [ -d "$o" ] || continue; for d in "$o"/*/; do [ -d "$d" ] || continue; '
        'echo "dir ${d%/}"; for s in "$d"*/; do [ -d "$s" ] && echo "sub ${s%/}"; done; '
        "done; done; true"
    )
    rc, out = sess.run(script, 60)
    if rc != 0:
        return None
    folders: dict[str, list[str]] = {}
    last = ""
    for line in out.splitlines():
        kind, _, rest = line.partition(" ")
        if kind == "elsewhere":
            return f"elsewhere: {rest}"
        if kind == "dir":
            last = rest
            folders[last] = []
        elif kind == "sub" and last:
            folders[last].append(rest.rsplit("/", 1)[1])
    return folders


def unproven_reason(repo: Repo, host: str, sess: Session, run_dir: str, name: str) -> str | None:
    """None when every output folder of an old finished run is proven pulled (or the run keeps
    none), else why it is not."""
    found = output_folders(sess, run_dir)
    if found is None:
        return "cannot list its output folders on the host; left alone"
    if isinstance(found, str):
        return None  # outputs live elsewhere: nothing here to lose
    if not found:
        return "old and finished but no PULLED marker and no output folder to prove"
    record = Session(repo.state, f"host-{host}-{name}", Remote("unused"))
    missing = []
    for path, subs in found.items():
        folder = path.rsplit("/", 1)[1]
        if not SAFE_PATH.match(path):
            missing.append(f"{folder} (unusual name)")
        elif not (pulled_on_host(sess, path) or covered(record, folder, subs)):
            missing.append(folder)
    if missing:
        return (
            "output folder(s) not proven pulled (no matching PULLED marker or record): "
            + ", ".join(missing)
        )
    return None


def covered(record: Session, folder: str, subs: list[str]) -> bool:
    """True when the local session record covers the whole folder: its name is synced, or it
    holds page folders and every one is synced or pulled (`<folder>/<page>`)."""
    synced = set(record.get("synced") or [])
    pages = set(record.get("pulled_pages") or [])
    if folder in synced:
        return True
    return bool(subs) and all(s in synced or f"{folder}/{s}" in pages for s in subs)
