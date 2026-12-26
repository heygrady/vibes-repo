"""A job that reads its inputs from Google Drive and files its own results there
(docs/drive-jobs.md).

```json
"drive": {"reads": {"model": "card-join/models/loop-s06"}, "writes": "card-join/scores",
          "run": "${RUN}", "as": "part"}
```

Paths are under the repo's Drive folder (`driveRoot` in scheduler.json, default
`projects/<name>`). The spec never names a login: Colab uses its mount, another host the rclone
login its hosts.json entry names (`rclone_remote`). `drive_host.py` does the moving, on the host;
the Mac only pulls the logs, the telemetry and the receipt.
"""

from __future__ import annotations

import json
import re
import shlex
import time
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from vibes_store import drive

from . import budget_host, drive_host, drive_inputs, drive_pack
from .drive_check import join, mac_spec
from .log import say
from .pull import WEIGHTS, pull_dir, pull_files, pull_top_files
from .repo import Host, Repo
from .ssh import Session
from .watch import DRIVER_FOLDERS, PLAN, PLAN_FILE, plan_skipped

HELPER = "vibes_drive_job.py"
JOB_RUN = "drive-run.sh"  # the job's own run step, under the wrapper's run.sh
STATE = "drive"  # in the run folder: status.json, done.txt, RECEIPT.json
INPUTS = "in/drive"  # in the run folder; `in/` is outside the setup key
KNOWN = {"reads", "writes", "run", "as", "mount_wait_s", "fetch_gib", "brings", "pack"}
TRIAL_DAYS = 1
BRINGS_MAX = "100M"  # `drive.brings` is for small results; `find -size` rounds up to whole MiB
BRINGS_FILES, BRINGS_BYTES = 50, 200 * 10**6  # more than this in all: none comes home
READ_KEYS = {"from", "only", "later"}
NAME = re.compile(r"[a-z][a-z0-9_]*")
RUN = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")


def _bad_path(path: object) -> bool:
    text = str(path or "").strip()
    return not text or text.startswith(("/", "~")) or ":" in text or ".." in text.split("/")


def problem(job: dict[str, Any], conf: Host) -> str | None:
    """Why a job's `drive` cannot run on this host, or None (no `drive`: None)."""
    if job.get("drive") is None:
        return None
    return section_problem(job) or login_problem(conf)


def section_problem(job: dict[str, Any]) -> str | None:
    """Why the `drive` section itself is wrong on any host, or None."""
    raw = job.get("drive")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        return "`drive` must be an object (reads, writes, run, as)"
    unknown = sorted(set(raw) - KNOWN)
    if unknown:
        return f"drive: unknown field(s) {', '.join(unknown)}"
    reads = raw.get("reads") or {}
    if not isinstance(reads, dict) or any(not NAME.fullmatch(str(n)) for n in reads):
        return "drive.reads maps lower-case names to folders on Drive"
    for name, read in reads.items():
        if isinstance(read, dict) and (wrong := _read_problem(read)):
            return f"drive.reads.{name}: {wrong}"
    for label, path in [
        *((f"reads.{n}", r.get("from") if isinstance(r, dict) else r) for n, r in reads.items()),
        ("writes", raw.get("writes")),
    ]:
        if _bad_path(path):
            return f"drive.{label} must be a folder under the repo's Drive folder, got {path!r}"
    if raw.get("as", "part") not in ("part", "version"):
        return "drive.as is `part` (one run of a growing product) or `version` (the whole folder)"
    if not RUN.fullmatch(str(raw.get("run") or job["name"])):
        return f"drive.run {raw.get('run')!r} is not a folder name"
    size = raw.get("fetch_gib")
    if size is not None and (
        isinstance(size, bool) or not isinstance(size, int | float) or size <= 0
    ):
        return f"drive.fetch_gib is the download's size in GiB, got {size!r}"
    if not isinstance(raw.get("pack", False), bool):
        return "drive.pack is true or false"
    brings = raw.get("brings") or []
    if not isinstance(brings, list) or any(_bad_path(b) for b in brings):
        return "drive.brings lists files under `outputs_dir`, such as `model/metrics.json`"
    if not job.get("outputs_dir"):
        return "a drive job needs `outputs_dir`: its finished folders are what gets filed"
    for key in ("queue", "serve"):
        if job.get(key):
            return f"a job cannot have both `drive` and `{key}`"
    return None


def _read_problem(read: dict[str, Any]) -> str | None:
    unknown = sorted(set(read) - READ_KEYS)
    if unknown:
        return f"unknown field(s) {', '.join(unknown)} (it takes from, only, later)"
    only = read.get("only", ["*"])
    if not isinstance(only, list) or not only or any(_bad_path(p) for p in only):
        return "`only` lists the files to fetch as globs under the folder, such as `core/**`"
    if not isinstance(read.get("later", False), bool):
        return "`later` is true or false"
    return None


def login_problem(conf: Host) -> str | None:
    """Why this host cannot reach Drive for a `drive` job, or None."""
    if conf.gdrive_mount or conf.rclone_remote:
        if conf.drive_path is not None:
            return None
        return (
            f"{conf.name}'s Drive login starts at {conf.drive_root} (`drive_root`), and this "
            f"repo's folder {conf.drive_folder} is not under it: writing there would make a second "
            "copy of the folder. Name a login that starts at My Drive"
        )
    return f"{conf.name} has no Drive login: set `rclone_remote` in its hosts.json entry"


def relayed(job: dict[str, Any], conf: Host) -> str | None:
    """Why this run's results would go through the machine that launched it although the host can
    file them on Drive itself, or None. A queue or server job, this machine, and a job that says
    why in `drive_reason` are left alone."""
    if any(job.get(k) for k in ("drive", "drive_reason", "queue", "serve")):
        return None
    if not job.get("outputs_dir") or conf.is_local or login_problem(conf):
        return None
    return (
        f"its results are pulled through this machine, and {conf.name} can file them on Drive "
        "itself: add a `drive` section (docs/drive-jobs.md; `brings` names the small files that "
        "still come home), or say why not in `drive_reason`"
    )


def destination(job: dict[str, Any], mode: str, stamp: str = "") -> str:
    """This run's own folder. A smoke or burn-in never lands in the product, and each is new."""
    d = job["drive"]
    if mode != "full":
        return f"jobs/{job['name']}/outputs/{stamp or time.strftime('%Y%m%d-%H%M%S')}"
    if d.get("as", "part") == "version":
        return str(d["writes"]).strip("/")
    return f"{str(d['writes']).strip('/')}/parts/{d.get('run') or job['name']}"


def root_spec(conf: Host) -> str:
    """The repo's Drive folder as `vibes_store.drive.from_spec` reads it on the host, whatever
    folder the host's login starts at (`Host.drive_path`)."""
    if conf.gdrive_mount:
        return f"{conf.gdrive_mount}/{conf.drive_path}".rstrip("/")
    return f"rclone:{conf.rclone_remote}:{conf.drive_path}"


def env_for(job: dict[str, Any], repo: Repo, conf: Host, remote: str, mode: str) -> dict[str, str]:
    """What the helper reads, and what the job's own script uses: `$DRIVE_IN_<NAME>` (each input's
    local folder) and `$DRIVE_DONE` (the parts this run already filed, one per line)."""
    d = job["drive"]
    reads = {
        name: {
            **(read if isinstance(read, dict) else {}),
            "from": str(read["from"] if isinstance(read, dict) else read).strip("/"),
            "to": f"{remote}/{INPUTS}/{name}",
        }
        for name, read in (d.get("reads") or {}).items()
    }
    env = {
        "DRIVE_JOB_NAME": str(job["name"]),
        "DRIVE_HOST": conf.name,
        "DRIVE_ROOT": root_spec(conf),
        "DRIVE_DEST": destination(job, mode),
        "DRIVE_READS": json.dumps(reads),
        "DRIVE_OUTPUTS": str(job["outputs_dir"]),
        "DRIVE_MARKER": str(job.get("page_marker") or job.get("done_marker") or "DONE"),
        "DRIVE_NOT_OUTPUTS": " ".join(DRIVER_FOLDERS),
        "DRIVE_STATE": f"{remote}/{STATE}",
        "DRIVE_CACHE": conf.drive_cache,
        **conf.disk_limits,
        "DRIVE_PLAN": f"{job['outputs_dir']}/{PLAN}/{PLAN_FILE}",
        "DRIVE_DONE": f"{remote}/{STATE}/{drive_host.DONE_LIST}",
        "DRIVE_CODE_VERSION": str(job.get("code_version") or ""),
        **{f"DRIVE_IN_{n.upper()}": r["to"] for n, r in reads.items()},
    }
    if d.get("pack"):
        env["DRIVE_PACK"] = "1"
    if job.get("drop_weights"):
        env["DRIVE_DROP"] = " ".join(WEIGHTS)
    if d.get("fetch_gib") is not None:
        env["DRIVE_FETCH_GIB"] = str(d["fetch_gib"])
    if conf.gdrive_mount:
        env["DRIVE_MOUNT"] = conf.gdrive_mount
        env["DRIVE_MOUNT_WAIT_S"] = str(d.get("mount_wait_s") or 3600)
    if mode != "full":
        until = date.today() + timedelta(days=TRIAL_DAYS)
        env["DRIVE_LEASE"] = json.dumps(
            {
                "designation": "scratch",
                "owner": f"{job.get('repo') or repo.label}, {job.get('track') or 'jobs'} track",
                "purpose": f"{mode} run of {job['name']}",
                "lease": {"who": "vibes-scheduler", "why": "a trial", "until": until.isoformat()},
            }
        )
    return env


def wrapper() -> str:
    """run.sh for a Drive job: fetch, run the job's own step while finished parts are filed, file
    the rest. On the time bound (TERM) the job's step ends and what it finished is still filed."""
    return f"""#!/bin/bash
# vibes-scheduler Drive wrapper: this machine fetches its inputs and files its own results
here=$(cd "$(dirname "$0")" && pwd)
helper="$here/{HELPER}"
python3 "$helper" begin || exit $?
if [ -f "$DRIVE_STATE/{drive_host.SKIP}" ]; then exit 0; fi
python3 "$helper" later &
later=$!
trap 'echo "[drive] stopping: filing what is finished"' TERM
python3 "$helper" watch &
watcher=$!
if [ -n "${{DRIVE_STEP:-}}" ]; then bash -c "$DRIVE_STEP"  # the container, from driver.sh
else bash "$here/{JOB_RUN}"; fi
rc=$?
kill "$later" 2>/dev/null  # an input the job never asked for
touch "$DRIVE_STATE/{drive_host.STOP}"  # it ends between two parts, never inside one
while kill -0 "$watcher" 2>/dev/null; do wait "$watcher"; done
python3 "$helper" end "$rc"
"""


def stage(send: Callable[[str, bytes], None], remote: str) -> None:
    send(f"cat > {remote}/{HELPER}", Path(drive_host.__file__).read_bytes())
    send(f"cat > {remote}/vibes_drive_inputs.py", Path(drive_inputs.__file__).read_bytes())
    send(f"cat > {remote}/vibes_drive.py", Path(drive.__file__).read_bytes())
    send(f"cat > {remote}/vibes_budget.py", Path(budget_host.__file__).read_bytes())
    send(f"cat > {remote}/vibes_drive_pack.py", Path(drive_pack.__file__).read_bytes())
    send(f"cat > {remote}/run.sh", wrapper().encode())


def pull_records(
    sess: Session, job: dict[str, Any], remote: str, local_root: Path, repo: Repo
) -> int:
    """All the Mac takes from a Drive job: telemetry, the plan, `drive/`'s small files and the
    small results `drive.brings` names. A named file over `BRINGS_MAX` stays on Drive, and so do
    all of them when they are more than `BRINGS_FILES` files or `BRINGS_BYTES`."""
    failed = 0
    for name in DRIVER_FOLDERS:
        path = f"{job['outputs_dir']}/{name}"
        if sess.run(f"test -d {path}")[0] == 0 and not pull_dir(sess, path, local_root / name):
            failed += 1
    pull_top_files(sess, {"outputs_dir": f"{remote}/{STATE}"}, local_root / STATE)
    if brings := job["drive"].get("brings"):
        names = " -o ".join(f"-path {shlex.quote(f'./{b}')}" for b in brings)
        rc, out = sess.run(
            f"cd {shlex.quote(job['outputs_dir'])} 2>/dev/null && "
            f"find . \\( {names} \\) -type f -exec wc -c {{}} +"
        )
        rows = [line.split(None, 1) for line in out.splitlines()] if rc == 0 else []
        sizes = [int(r[0]) for r in rows if len(r) == 2 and r[1].startswith("./")]
        if len(sizes) > BRINGS_FILES or sum(sizes) > BRINGS_BYTES:
            say(
                f"drive.brings matches {len(sizes)} files, {sum(sizes) / 1e6:.0f} MB (over "
                f"{BRINGS_FILES} files or {BRINGS_BYTES / 1e6:.0f} MB): none came home, they are "
                f"on Drive. To get them:\n  {fetch_line(sess, job, remote, local_root, repo)}"
            )
            return failed
        which = f"\\( {names} \\) -size -{BRINGS_MAX}"
        failed += pull_files(sess, job["outputs_dir"], which, local_root)[1]
        for b in brings:
            if not any(local_root.glob(b)):
                say(f"drive.brings: nothing came home for {b}")
    return failed


def fetch_line(
    sess: Session, job: dict[str, Any], remote: str, local_root: Path, repo: Repo
) -> str:
    """The command that brings this run's named results from Drive to this Mac."""
    _, out = sess.run(f"sed -n 's/^export DRIVE_DEST=//p' {shlex.quote(remote + '/job.env')}", 30)
    words = shlex.split(out)
    dest = words[0] if words else str(job["drive"]["writes"]).strip("/")
    if job["drive"].get("pack") and (repo.root / "storage/homes.json").is_file():
        repo_root = shlex.quote(str(repo.root))
        return f"python -m vibes_store.cache --repo {repo_root} fetch .archive/{shlex.quote(dest)}"
    brings = job["drive"]["brings"]
    only = " ".join(f"--include {shlex.quote('/' + b.replace('*', '**'))}" for b in brings)
    source = shlex.quote(join(mac_spec(repo), dest))
    return f"rclone copy {source} {shlex.quote(str(local_root))} {only}"


def finish(
    sess: Session, job: dict[str, Any], remote: str, local_root: Path, code: int, repo: Repo
) -> int:
    """After the job: its records come home; success needs the receipt."""
    (local_root / STATE / drive_host.RECEIPT).unlink(missing_ok=True)  # never an earlier run's
    failed = pull_records(sess, job, remote, local_root, repo)
    receipt = local_root / STATE / drive_host.RECEIPT
    if receipt.is_file():
        parts = json.loads(receipt.read_text())["parts"]
        packed = sum(bool(p.get("packed")) for p in parts.values())
        note = f", {packed} packed" if packed else ""
        say(f"{job['name']}: {len(parts)} part(s) complete on Drive{note}")
    elif code == 0 and plan_skipped(local_root / PLAN / PLAN_FILE):
        say(f"{job['name']}: its plan found nothing to run")
    elif code == 0:
        say(f"{job['name']} exited 0 but left no receipt: its results are not proven on Drive")
        return 1
    return code or (1 if failed else 0)


def on_drive(sess: Session, remote: str) -> bool:
    """True when the host holds this run's receipt: `clean` has nothing to lose."""
    return sess.run(f"test -s {remote}/{STATE}/{drive_host.RECEIPT}")[0] == 0
