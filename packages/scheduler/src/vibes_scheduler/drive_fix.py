"""`storage --gdrive --fix`: delete the repo's expired scratch folders on Drive, to Drive's trash
(docs/storage.md#fix-on-drive). Nothing else goes: not a `keep`, an only copy, an old product
version or anything a record does not clearly call expired scratch.
"""

from __future__ import annotations

import datetime as dt
from collections import Counter
from dataclasses import dataclass
from typing import Any

from . import drive_check, storage_host
from .log import say
from .repo import Repo

GRACE_DAYS = 3  # past the lease's last day
CAP_BYTES = 200 * 2**30  # in one pass, else `--force`
CAP_FOLDERS = 50
# Where runs leave their output. A run's record travels with its files, so a model's folder can hold
# a part that still says "scratch" (football-scans, 2026-12-25): elsewhere only a person deletes.
PLACES = ("expired", "jobs", "scratch", "work")


@dataclass(frozen=True)
class Expired:
    path: str  # under the repo's Drive folder
    bytes: int
    until: str
    record: str  # its asset.json as listed, read again right before deleting


def expired(rec: dict[str, Any], cutoff: str) -> bool:
    until = (rec.get("lease") or {}).get("until")
    return bool(until) and until <= cutoff


def inside(path: str, folder: str) -> bool:
    return path == folder or path.startswith(folder + "/")


def why_kept(found: drive_check.Scan, folder: str, cutoff: str, twins: list[str]) -> str | None:
    """Why an expired scratch folder stays all the same, or None."""
    if "/" not in folder:
        return "a top folder of the repo is never deleted"
    if folder.split("/")[0] == "projects":
        return "it sits in a nested copy of the Drive path: merge that by hand"
    if folder.split("/")[0] not in PLACES:
        places = ", ".join(f"{p}/" for p in PLACES)
        return f"it is outside {places}: fix its record, or delete it by hand"
    for above, text in found.records.items():
        if above and above != folder and inside(folder, above):
            rec = storage_host.parse_record(text)
            if isinstance(rec, str) or rec.get("designation") == "keep":
                return f"it is part of {above}, which says keep or has a bad record"
    if any(inside(t, folder) or inside(folder, t) for t in twins):
        return "a name in or above it is held twice: a path reaches only one of the two"
    for entry in found.entries:
        path = entry["Path"]
        if not entry.get("IsDir") and inside(path, folder):
            parent, _, name = path.rpartition("/")
            if name == "_filing":
                return f"{parent} is still being filed"
            if name == "asset.json" and parent not in found.records:
                return f"{path} could not be read"
    for sub, text in found.records.items():
        if not inside(sub, folder):
            continue
        rec = storage_host.parse_record(text)
        where = "it" if sub == folder else sub
        if isinstance(rec, str):
            return f"{where} has a bad record: {rec}"
        if rec.get("designation") == "keep":
            return f"{where} says keep"
        if rec.get("record") == "this":
            return f"{where} says its only copy is there"
        if str(rec.get("record", "")).startswith("external:"):
            return f"{where} belongs to another repo"
        if not expired(rec, cutoff):
            return f"{where} has a later or no lease date"
    return None


def candidates(
    found: drive_check.Scan, today: dt.date
) -> tuple[list[Expired], list[tuple[str, str]]]:
    """The folders that go, and the expired scratch that stays with why."""
    cutoff = (today - dt.timedelta(days=GRACE_DAYS)).isoformat()
    counts = Counter(e["Path"] for e in found.entries)
    twins = [p for p, n in counts.items() if n > 1]
    go: list[Expired] = []
    kept: list[tuple[str, str]] = []
    for folder in sorted(found.records, key=lambda p: (p.count("/"), p)):
        rec = storage_host.parse_record(found.records[folder])
        if isinstance(rec, str) or rec.get("designation") != "scratch":
            continue
        if not folder or not expired(rec, cutoff) or any(inside(folder, g.path) for g in go):
            continue
        if why := why_kept(found, folder, cutoff, twins):
            kept.append((folder, why))
            continue
        size = sum(
            max(0, e.get("Size", 0))
            for e in found.entries
            if not e.get("IsDir") and inside(e["Path"], folder)
        )
        go.append(Expired(folder, size, rec["lease"]["until"], found.records[folder]))
    return go, kept


def log_line(repo: Repo, spec: str, item: Expired) -> None:
    now = dt.datetime.now()
    repo.state.mkdir(parents=True, exist_ok=True)
    line = (
        f"{now:%Y-%m-%d %H:%M} {drive_check.join(spec, item.path)} "
        f"({drive_check.gib(item.bytes)}, lease ended {item.until}): expired scratch, moved to "
        "Drive's trash by storage --fix\n"
    )
    with (repo.state / f"cleanup-{now:%Y-%m-%d}.txt").open("a") as log:
        log.write(line)


def delete(repo: Repo, spec: str, item: Expired) -> bool:
    """One folder to Drive's trash, if its record still says what it said; False on a failure."""
    at = drive_check.join(spec, item.path)
    rc, text, _ = drive_check.rclone("cat", f"{at}/asset.json")
    if rc != 0 or text != item.record:
        say(f"drive fix: skipped {item.path}: its record changed or cannot be read")
        return True
    # said outright, so no rclone setting can turn the trash off
    rc, _, err = drive_check.rclone("purge", "--drive-use-trash=true", at)
    if rc != 0:
        say(f"drive fix: failed {item.path}: {' '.join(err.split())[-200:] or rc}")
        return False
    log_line(repo, spec, item)
    say(f"drive fix: deleted {item.path} ({drive_check.gib(item.bytes)}, lease {item.until})")
    return True


def fix(
    repo: Repo,
    found: drive_check.Scan,
    dry_run: bool = False,
    force: bool = False,
    today: dt.date | None = None,
) -> int:
    """Delete the expired scratch of one listing; 1 when a delete failed or the cap stopped it."""
    go, kept = candidates(found, today or dt.date.today())
    for path, why in kept:
        say(f"drive fix: kept {path}: {why}")
    if not go:
        say("drive fix: no expired scratch to delete")
        return 0
    total = sum(g.bytes for g in go)
    over = (total > CAP_BYTES or len(go) > CAP_FOLDERS) and not force
    if over:
        say(
            f"drive fix: nothing deleted: {len(go)} folder(s), {drive_check.gib(total)} is over "
            f"the cap of {CAP_FOLDERS} folders or {drive_check.gib(CAP_BYTES)} a pass. Read them "
            "(`--dry-run`), then add `--force`"
        )
        if not dry_run:
            return 1
    if dry_run:
        for g in go:
            size = drive_check.gib(g.bytes)
            say(f"drive fix: would delete {g.path} ({size}, lease {g.until})")
        return 0
    results = [delete(repo, found.spec, g) for g in go]
    return 0 if all(results) else 1
