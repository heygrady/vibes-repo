"""Bulk retention: `clean --older-than 7d` across every run on a host.

Three ages (docs/storage.md#retention-clean---older-than), the first two host settings: a smoke
or burn-in run folder is scratch and goes `trial_retention` (1d) after it ended, or once the full
run of the same job finished green; a full run that ended green goes `filed_retention` (3d) after
its Drive receipt; everything else goes past the age asked for (finished: its DONE file;
unfinished: nothing in the run folder touched since). A full run with no receipt is first listed
as having no copy on Drive and goes on a pass a day or more later (`holds`). Nothing goes that is
queued or running, has a live PID, is linked into, is held, or has an `asset.json` saying `keep`
or that its only copy is there. Each deletion is a dated line with its reason in the host's
`cleanup-<date>.txt` (`safe_delete`). `--keep-unproven` turns the early rules off and keeps the
old rule for finished runs: only proven pulled ones go (the run's PULLED marker, or every output
folder proven by its own marker or the local session record; `OUTPUTS` `elsewhere:` runs hold
nothing to lose). After a pass, broken symlinks under the host root are listed as a warning.
"""

from __future__ import annotations

import re
import shlex
import time
from collections.abc import Sequence
from dataclasses import dataclass

from .detached import alive, live_runs_script
from .holds import MARK, WAIT_S, how_to_file, keeping_age
from .log import die, say
from .portable import broken_links as broken_links_script
from .pull import PULLED, pulled_on_host
from .repo import Host, Repo
from .spec import OUTPUTS_FILE
from .ssh import Remote, Session

AFTER_JOB_S = 3600  # the pass walks the whole host for links: a minute, with the GPU idle
UNITS = {"h": 60, "d": 1440, "w": 10080}
SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+$")


def parse_age(text: str) -> int:
    """`7d`, `36h` or `2w` as minutes."""
    m = re.fullmatch(r"(\d+)([hdw])", text.strip())
    if not m or int(m[1]) == 0:
        die(f"--older-than {text!r}: expected a count and h, d or w (for example 7d)")
    return int(m[1]) * UNITS[m[2]]


TRIALS = ("smoke", "burnin")
# an asset.json that pins a run folder: the only copy is here, or it is kept on purpose
SOLE = '"(record"[[:space:]]*:[[:space:]]*"this|designation"[[:space:]]*:[[:space:]]*"keep)"'


@dataclass(frozen=True)
class RunRow:
    name: str
    state: str  # active | unfinished (past the age) | young | old (finished past the age)
    marker: bool
    mode: str = ""  # the run's MODE file
    code: str = ""  # DONE's exit code
    done: int | None = None  # when DONE was written (host seconds)
    filed: int | None = None  # when the Drive receipt was written
    warned: int | None = None  # when a pass listed it as having no copy on Drive
    quiet: bool = False  # nothing in the folder touched within the trial age
    sole: bool = False  # an asset.json inside says keep, or that the only copy is here
    now: int = 0  # the host's clock


def list_runs(
    sess: Session,
    root: str,
    path: Sequence[str],
    minutes: int,
    slurm: bool = True,
    local: bool = False,
    trial_minutes: int = 1440,
) -> list[RunRow] | None:
    """Every run folder under `<root>/runs`, in one ssh call; None when the host (or its Slurm
    queue) could not be read. An unreadable queue never reads as "nothing is running". With no
    Slurm (`slurm=False`, a detached host) a live PID alone marks a run active."""
    runs = shlex.quote(f"{root}/runs")
    queue = 'q=$(squeue -h -o %i) || exit 4; q=" $(echo $q) "; ' if slurm else 'q=" "; '
    script = (
        f"export PATH={':'.join(path)}:$PATH; cd {runs} || exit 3; "
        + queue
        + "now=$(date +%s); "
        + 'for d in */; do n=${d%/}; [ -d "$n" ] || continue; j=$(cat "$n/SLURM_JOB" 2>/dev/null); '
        'if [ -n "$j" ]; then case "$q" in *" $j "*) echo "$n active -"; continue;; esac; fi; '
        'p=$(cat "$n/PID" 2>/dev/null); '
        f'if [ -n "$p" ]; then {alive("$n", local)} && {{ echo "$n active -"; continue; }}; fi; '
        f'm=none; [ -f "$n/{PULLED}" ] && m=marker; '
        'if [ ! -f "$n/DONE" ]; then '
        f'if [ -z "$(find "$n" -maxdepth 1 -mmin -{minutes})" ]; then s=unfinished; '
        "else s=young; fi; "
        f'elif [ -n "$(find "$n/DONE" -mmin +{minutes})" ]; then s=old; '
        "else s=young; fi; "
        'o=$(head -1 "$n/MODE" 2>/dev/null); c=$(head -1 "$n/DONE" 2>/dev/null); '
        'e=$([ -f "$n/DONE" ] && date -r "$n/DONE" +%s); '
        'f=$([ -s "$n/drive/RECEIPT.json" ] && date -r "$n/drive/RECEIPT.json" +%s); '
        f'w=$(head -1 "$n/{MARK}" 2>/dev/null); '
        '[ -n "$w" ] && [ "$w" -ge "$(date -r "$n" +%s)" ] && [ "$w" -ge "${e:-0}" ] || w=; '
        f'u=-; [ -z "$(find "$n" -maxdepth 1 -mmin -{trial_minutes})" ] && u=quiet; '
        'k=-; [ -n "$(find "$n" -maxdepth 4 -name asset.json -exec '
        f"grep -lE '{SOLE}' {{}} + 2>/dev/null)\" ] && k=sole; "
        'echo "$n $s $m ${o:--} ${c:--} ${e:--} ${f:--} $u $k ${w:--} $now"; done'
    )
    rc, out = sess.run(script, 600)
    if rc != 0:
        return None
    rows = []
    for line in out.splitlines():
        parts = line.split()
        if len(parts) == 3:
            rows.append(RunRow(parts[0], parts[1], parts[2] == "marker"))
        elif len(parts) == 11:
            name, state, mark, mode, code, done, filed, quiet, sole, warned, now = parts
            rows.append(
                RunRow(
                    name,
                    state,
                    mark == "marker",
                    "" if mode == "-" else mode,
                    "" if code == "-" else code,
                    int(done) if done.isdigit() else None,
                    int(filed) if filed.isdigit() else None,
                    int(warned) if warned.isdigit() else None,
                    quiet == "quiet",
                    sole == "sole",
                    int(now),
                )  # fmt: skip
            )
    return rows


def trial_of(row: RunRow) -> str | None:
    """The mode of a practice run (smoke or burn-in), else None. A run with no `MODE` file is
    judged by its name's ending."""
    if row.mode:
        return row.mode if row.mode in TRIALS else None
    return next((m for m in TRIALS if row.name.endswith(f"-{m}")), None)


def early_reason(row: RunRow, rows: dict[str, RunRow], trial: str, filed: str) -> str | None:
    """Why a run goes before the age rule, or None. A practice run goes `trial` after it ended,
    or once the full run of its job finished green after it; a full run that ended green goes
    `filed` after its Drive receipt. A pull to the Mac is not a filing."""
    mode = trial_of(row)
    if mode:
        wait = parse_age(trial) * 60
        if (row.done and row.now - row.done >= wait) or (row.done is None and row.quiet):
            return f"{mode} run, scratch {trial} after it ended"
        full = rows.get(row.name.removesuffix(f"-{mode}"))
        if (
            full
            and full.name != row.name
            and not trial_of(full)
            and full.code == "0"
            and full.done
            and (row.done is None and row.quiet or row.done and row.done <= full.done)
        ):
            return f"{mode} run, and the full run {full.name} has finished green"
        return None
    if row.code == "0" and row.filed and row.now - row.filed >= parse_age(filed) * 60:
        return f"results filed (a Drive receipt) more than {filed} ago"
    return None


def broken_links(sess: Session, root: str, uv_cache_dir: str | None) -> list[str]:
    """Broken symlinks under the host root, minus uv cache git checkouts."""
    skip = "-not -path '*/git-v0/*' -not -path '*/.cache/uv/*'"
    if uv_cache_dir and SAFE_PATH.match(uv_cache_dir):
        skip += f" -not -path {shlex.quote(uv_cache_dir + '/*')}"
    rc, out = sess.run(broken_links_script(root, skip), 300)
    return [x for x in out.splitlines() if x] if rc == 0 else []


def list_unfiled(sess: Session, conf: Host, rows: list[RunRow], dry_run: bool) -> None:
    """Say which full runs are due but have no copy on Drive, and start their day's wait."""
    new = [r.name for r in rows if r.warned is None and not dry_run]
    if new:  # one connection, however many runs
        marks = [keeping_age(f"{conf.root}/runs/{n}", MARK, '"$(date +%s)"') for n in new]
        sess.run("; ".join(marks), 120)
    for row in rows:
        since = "" if row.warned is None else " (listed less than a day ago)"
        say(f"no copy on Drive: {row.name}: kept for now{since}")
    wait = "; a dry run starts no wait" if dry_run else ""
    say(
        f"{len(rows)} run(s) have no copy on Drive. A pass at least 24 h after the first listing "
        f"removes them{wait}"
    )
    say(how_to_file(conf))
    say("or keep one: `vibes-scheduler host hold RUN --until DATE --why TEXT`")


def clean_old(
    repo: Repo,
    older_than: str,
    host: str | None = None,
    remote: Remote | None = None,
    dry_run: bool = False,
    keep_unproven: bool = False,
) -> int:
    """Delete the runs the module doc says may go, through the safe delete (link guard, one dated
    log line each with its reason). `keep_unproven` turns the early rules off."""
    from .safe_delete import Target, safe_delete  # safe_delete imports this module

    conf = repo.host(host)
    if conf.is_colab:
        say(f"{conf.name} is thrown away with its session: nothing to clean")
        return 0
    minutes = parse_age(older_than)
    trial, filed = (
        min((conf.trial_retention, older_than), key=parse_age),
        min((conf.filed_retention, older_than), key=parse_age),
    )
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or conf.remote())
    rows = list_runs(
        probe,
        conf.root,
        conf.path,
        minutes,
        slurm=not conf.is_detached,
        local=conf.is_local,
        trial_minutes=parse_age(trial),
    )
    if rows is None:
        die(f"cannot read the runs or the Slurm queue on {conf.name}; nothing deleted")
    by_name = {r.name: r for r in rows}
    targets, unproven, kept, waiting = [], [], 0, []
    for row in rows:
        run_dir = f"{conf.root}/runs/{row.name}"
        early = None
        if SAFE_NAME.match(row.name) and row.state != "active" and not keep_unproven:
            early = early_reason(row, by_name, trial, filed)
        why = early
        if not SAFE_NAME.match(row.name):
            unproven.append((row.name, "unusual folder name; left alone"))
        elif row.state == "active" or (row.state == "young" and not early):
            kept += 1  # queued, running or inside the age: not ours to judge
        elif row.sole:
            unproven.append(
                (row.name, "its asset.json says keep, or only copy here: file it on Drive first")
            )
        elif early:
            pass
        elif row.state == "unfinished":
            if keep_unproven:
                unproven.append((row.name, "no DONE file (unfinished); left alone"))
            else:
                why = f"unfinished and untouched past {older_than}"
        elif row.marker:
            why = "pulled (PULLED marker)"
        elif not keep_unproven:
            why = f"older than {older_than}, no pull proof (age rule)"
        else:
            missing = unproven_reason(repo, conf.name, probe, run_dir, row.name)
            if missing is None:
                why = "pulled (outputs proven)"
            else:
                unproven.append((row.name, missing))
        if why and not row.sole and SAFE_NAME.match(row.name):
            if not trial_of(row) and row.filed is None:  # the only lasting copy may be here
                if row.warned is None or row.now - row.warned < WAIT_S:
                    waiting.append(row)
                    continue
                why += "; no copy on Drive, listed a day or more ago"
            targets.append(Target(run_dir, why))
    if waiting:
        list_unfiled(probe, conf, waiting, dry_run)
    for name, why in unproven:
        say(f"not deleted: {name}: {why}")
    deleted, refused = 0, 0
    if targets:
        deleted, refused = safe_delete(probe, conf, targets, dry_run, who="clean")
    say(
        f"{deleted} run(s) {'would be ' if dry_run else ''}removed, "
        f"{len(unproven) + refused} unproven, unfinished or linked, {kept} young or active, "
        f"on {conf.name}"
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
    """After a job: the retention pass for this repo on this host with the host's ages, then the
    environments (`envs.clean_envs`), the Drive cache (`input_cache.clean_inputs`), the disk
    budgets (`quota`) and the storage report (`storage.report_after_job`, no fix). At most once
    an hour per host, so a chain of short jobs does not wait on it each time; a full run still
    makes its own budget pass first. Never fatal: a failure is said, not raised."""
    stamp = repo.state / f"after-job-{re.sub(r'[^A-Za-z0-9._-]', '-', host or 'default')}.stamp"
    try:
        if stamp.exists() and 0 <= time.time() - stamp.stat().st_mtime < AFTER_JOB_S:
            say("host clean-up: done less than an hour ago, left for a later run")
            return
        stamp.parent.mkdir(parents=True, exist_ok=True)
        stamp.touch()  # before the pass: a job that ends meanwhile does not start a second one
    except OSError as e:
        say(f"host clean-up: cannot keep its hourly mark ({e}); running it")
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
    try:
        from .quota import relieve_if_over  # it imports this module

        relieve_if_over(repo, host, remote)
    except (Exception, SystemExit) as e:
        say(f"budget pass after the job skipped: {type(e).__name__}: {e}")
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
