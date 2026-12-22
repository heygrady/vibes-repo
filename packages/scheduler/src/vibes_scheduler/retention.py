"""Bulk retention: `clean --older-than 7d` across every run on a host.

The age rule is the owner's: a run past the age is junk. A run is deleted when it is older than
the age (finished: its DONE file; unfinished: nothing in the run folder touched since) and
nothing holds it: not queued or running in Slurm, no live PID in its PID file, and no symlink
under the host root pointing into it (a product lives there: it is kept and reported). Every
deletion is logged with its reason: "pulled" (the run's PULLED marker) or the age rule alone.
`--keep-unproven` keeps the old rule for finished runs: only proven pulled ones go (the run's
PULLED marker, or every output folder of the run proven by its own marker or the local session
record; `OUTPUTS` `elsewhere:` runs hold nothing to lose), and the rest, and all unfinished
runs, are listed with the reason. After a pass, broken symlinks under the host root are listed
as a warning. Local copies are not read here (`clean JOB.json` checks them).
"""

from __future__ import annotations

import re
import shlex
from collections.abc import Sequence
from dataclasses import dataclass

from .detached import alive, live_runs_script
from .log import die, say
from .portable import broken_links as broken_links_script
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
    state: str  # active | unfinished (past the age) | young | old (finished past the age)
    marker: bool


def list_runs(
    sess: Session,
    root: str,
    path: Sequence[str],
    minutes: int,
    slurm: bool = True,
    local: bool = False,
) -> list[RunRow] | None:
    """Every run folder under `<root>/runs`, in one ssh call; None when the host (or its Slurm
    queue) could not be read. An unreadable queue never reads as "nothing is running". With no
    Slurm (`slurm=False`, a detached host) a live PID alone marks a run active."""
    runs = shlex.quote(f"{root}/runs")
    queue = 'q=$(squeue -h -o %i) || exit 4; q=" $(echo $q) "; ' if slurm else 'q=" "; '
    script = (
        f"export PATH={':'.join(path)}:$PATH; cd {runs} || exit 3; "
        + queue
        + 'for d in */; do n=${d%/}; [ -d "$n" ] || continue; j=$(cat "$n/SLURM_JOB" 2>/dev/null); '
        'if [ -n "$j" ]; then case "$q" in *" $j "*) echo "$n active -"; continue;; esac; fi; '
        'p=$(cat "$n/PID" 2>/dev/null); '
        f'if [ -n "$p" ]; then {alive("$n", local)} && {{ echo "$n active -"; continue; }}; fi; '
        f'm=none; [ -f "$n/{PULLED}" ] && m=marker; '
        'if [ ! -f "$n/DONE" ]; then '
        f'if [ -z "$(find "$n" -maxdepth 1 -mmin -{minutes})" ]; then echo "$n unfinished $m"; '
        'else echo "$n young $m"; fi; '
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


def linked_into(sess: Session, root: str, run_dir: str) -> list[str] | None:
    """Symlinks under the host root pointing into `run_dir` (absolute targets; links inside the
    run itself do not count). None when the host could not answer: then the run is kept."""
    q = shlex.quote(run_dir)
    script = (
        f"find {shlex.quote(root)} -path {q} -prune -o -type l "
        f"\\( -lname {shlex.quote(run_dir + '/*')} -o -lname {q} \\) -print 2>/dev/null; true"
    )
    rc, out = sess.run(script, 300)
    return None if rc != 0 else [x for x in out.splitlines() if x]


def broken_links(sess: Session, root: str, uv_cache_dir: str | None) -> list[str]:
    """Broken symlinks under the host root, minus uv cache git checkouts."""
    skip = "-not -path '*/git-v0/*' -not -path '*/.cache/uv/*'"
    if uv_cache_dir and SAFE_PATH.match(uv_cache_dir):
        skip += f" -not -path {shlex.quote(uv_cache_dir + '/*')}"
    rc, out = sess.run(broken_links_script(root, skip), 300)
    return [x for x in out.splitlines() if x] if rc == 0 else []


def clean_old(
    repo: Repo,
    older_than: str,
    host: str | None = None,
    remote: Remote | None = None,
    dry_run: bool = False,
    keep_unproven: bool = False,
) -> int:
    """Delete runs older than `older_than` (the age rule; see the module doc), logging each
    deletion's reason; keep any run a symlink points into, and warn about broken links."""
    conf = repo.host(host)
    minutes = parse_age(older_than)
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or conf.remote())
    rows = list_runs(
        probe, conf.root, conf.path, minutes, slurm=not conf.is_detached, local=conf.is_local
    )
    if rows is None:
        die(f"cannot read the runs or the Slurm queue on {conf.name}; nothing deleted")
    removable, unproven, kept = [], [], 0
    for row in rows:
        run_dir = f"{conf.root}/runs/{row.name}"
        if not SAFE_NAME.match(row.name):
            unproven.append((row.name, "unusual folder name; left alone"))
        elif row.state in ("active", "young"):
            kept += 1  # queued, running or inside the age: not ours to judge
        elif row.state == "unfinished":
            if keep_unproven:
                unproven.append((row.name, "no DONE file (unfinished); left alone"))
            else:
                removable.append((row.name, f"unfinished and untouched past {older_than}"))
        elif row.marker:
            removable.append((row.name, "pulled (PULLED marker)"))
        elif not keep_unproven:
            removable.append((row.name, f"older than {older_than}, no pull proof (age rule)"))
        else:
            why = unproven_reason(repo, conf.name, probe, run_dir, row.name)
            if why is None:
                removable.append((row.name, "pulled (outputs proven)"))
            else:
                unproven.append((row.name, why))
    for name, why in unproven:
        say(f"not deleted: {name}: {why}")
    deleted = 0
    for name, why in removable:
        run_dir = f"{conf.root}/runs/{name}"
        links = linked_into(probe, conf.root, run_dir)
        if links is None:
            say(f"not deleted: {name}: cannot look for links into it; left alone")
        elif links:
            say(
                f"not deleted: {name}: a product lives in this run: move it to its record or "
                f"an asset, then repoint: {', '.join(links)}"
            )
            unproven.append((name, "linked into"))
        else:
            say(f"{'would remove' if dry_run else 'removing'} {run_dir}: {why}")
            deleted += 1
            if not dry_run:
                probe.run(f"rm -rf -- {shlex.quote(run_dir)}", 600)
    say(
        f"{deleted} run(s) {'would be ' if dry_run else ''}removed, "
        f"{len(unproven)} unproven, unfinished or linked, {kept} young or active, on {conf.name}"
    )
    if unproven:
        say(
            f"action: {len(unproven)} run(s) skipped (see above); `vibes-scheduler pull JOB.json` "
            "fetches outputs, `clean JOB.json --force` deletes one"
        )
    if not dry_run:
        broken = broken_links(probe, conf.root, conf.uv_cache_dir)
        if broken:
            more = f" (+{len(broken) - 20} more)" if len(broken) > 20 else ""
            shown = ", ".join(broken[:20]) + more
            say(f"WARNING: {len(broken)} broken link(s) under {conf.root} on {conf.name}: {shown}")
    return 0


def clean_after_job(repo: Repo, host: str | None, remote: Remote | None = None) -> None:
    """After a job: the retention pass for this repo on this host with the host's configured age,
    then the environments (`envs.clean_envs`), the Drive cache (`input_cache.clean_inputs`) and
    the storage report (`storage.report_after_job`, no fix). Never fatal: a failure is said, not
    raised."""
    try:
        conf = repo.host(host)
        clean_old(repo, conf.retention, host, remote)
    except (Exception, SystemExit) as e:
        say(f"retention pass after the job skipped: {type(e).__name__}: {e}")
    try:
        from .envs import clean_envs  # envs imports this module

        clean_envs(repo, host, remote)
    except (Exception, SystemExit) as e:
        say(f"environment eviction after the job skipped: {type(e).__name__}: {e}")
    try:
        from .input_cache import clean_inputs  # it imports this module

        clean_inputs(repo, host, remote)
    except (Exception, SystemExit) as e:
        say(f"Drive cache eviction after the job skipped: {type(e).__name__}: {e}")
    from .storage import report_after_job  # storage imports this module

    report_after_job(repo, host, remote)


def clean_uv_cache(
    repo: Repo,
    host: str | None = None,
    remote: Remote | None = None,
    dry_run: bool = False,
) -> int:
    """Run `uv cache clean` on an idle host (0 active Slurm jobs; on a detached host, no live
    run driver)."""
    conf = repo.host(host)
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or conf.remote())
    path = ":".join(conf.path)
    if conf.is_local and not (conf.uv_cache_dir or "").startswith(conf.root + "/"):
        die(f"{conf.name} uses this machine's own uv cache, outside {conf.root}: not cleaned")
    if conf.is_detached:
        rc, out = probe.run(live_runs_script(conf.root, local=conf.is_local) + "; echo @@0", 30)
        if rc != 0 or "@@0" not in out:
            die(f"cannot read the running jobs on {conf.name}; uv cache not cleaned")
        active = "\n".join(x for x in out.splitlines() if x.startswith("live "))
    else:
        rc, active = probe.run(f"export PATH={path}:$PATH; squeue -h -o %i", 30)
        if rc != 0:
            die(f"cannot read the Slurm queue on {conf.name}; uv cache not cleaned")
    if active.strip():
        say(f"host {conf.name} has active jobs; skipping uv cache clean")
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
