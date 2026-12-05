"""Bulk retention: `clean --older-than 7d` across every run on a host.

A run is deleted only when it is finished (a DONE file), older than the age, not queued or
running in Slurm, and proven pulled: its run folder holds the PULLED marker a verified pull
wrote, or the local session record lists outputs as synced. Every other run is listed with the
reason and left alone. Local copies are not read here (they need a job file; `clean JOB.json`
checks them).
"""

from __future__ import annotations

import re
import shlex
from collections.abc import Sequence
from dataclasses import dataclass

from .log import die, say
from .pull import PULLED
from .repo import Repo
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
        elif row.marker or recorded(repo, conf.name, row.name):
            removable.append(row.name)
        else:
            unproven.append((row.name, "old and finished but no PULLED marker or local record"))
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
    return 0


def recorded(repo: Repo, host: str, name: str) -> bool:
    """True when the local session record for this run lists pulled outputs."""
    sess = Session(repo.state, f"host-{host}-{name}", Remote("unused"))
    return bool(sess.get("synced") or sess.get("pulled_pages"))
