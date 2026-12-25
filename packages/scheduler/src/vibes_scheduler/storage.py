"""`vibes-scheduler storage`: the storage doctor for a host or a Drive folder (ticket
261218-standards-remote-storage-doctor, docs/storage.md#storage-doctor-storage).

The rows come from `storage_host` (staged and run on the host, or on Colab over its Drive mount)
or, for Drive from the Mac, from `drive_check` (one rclone listing);
the findings carry the Mac doctor's rule names. `--fix` prunes caches over budget, oldest first,
and deletes scratch past its lease, both through `safe_delete`; never `keep` or `sync`. On Drive it
deletes expired scratch only, to the trash (`drive_fix`).
"""

from __future__ import annotations

import json
import shlex
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from . import drive_check, drive_fix, holds, storage_host
from .log import die, say
from .repo import Host, Repo
from .safe_delete import Target, gib, safe_delete
from .ssh import Remote, Session
from .transports import gdrive_target

HELPER = "vibes_storage_host.py"


@dataclass(frozen=True)
class Finding:
    rule: str
    severity: str  # red | warning
    path: str
    message: str


def lease_clause(rec: dict[str, Any]) -> str:
    elsewhere = rec.get("record") not in (None, "", "this")
    if rec.get("designation") == "scratch" and rec.get("record") != "this":
        return "scratch is deletable by policy"
    if elsewhere and rec.get("verified"):
        return "deletable by policy (record verified)"
    return "NOT deletable by policy: record unverified or sole copy"


def findings(
    rows: list[dict[str, Any]], today: str, closed: Callable[[str], bool], on_drive: bool = False
) -> list[Finding]:
    """The policy's findings over the rows (`closed(ticket)`: is a `lease.closes` ticket closed).
    `keep` is only valid where the record is: `on_drive` it needs no bound, on a host it does."""
    out: list[Finding] = []

    def add(rule: str, path: str, message: str, severity: str = "red") -> None:
        out.append(Finding(rule, severity, path, message))

    for r in rows:
        path, size = r["path"], r["bytes"]
        if r["kind"] == "undesignated":
            what = "file" if r.get("file") else "folder"
            add(
                "storage-undesignated",
                path,
                f"{what} with no asset.json and no parent record ({gib(size)})",
            )
        elif r["kind"] == "bad":
            add("storage-bad-record", path, r["error"])
        if r["kind"] != "asset":
            continue
        rec = r["record"]
        kind = rec["designation"]
        lease = rec.get("lease") or {}
        if kind == "cache" and not rec.get("rebuild"):
            add("storage-bad-record", path, "cache without a rebuild command and cost")
        if kind == "scratch" and not lease.get("until"):
            add("storage-no-lease", path, "scratch without a lease end date")
        late = bool(lease.get("until")) and lease["until"] < today
        if late or (lease.get("closes") and closed(str(lease["closes"]))):
            when = f"ended {lease['until']}" if late else f"closed with ticket {lease['closes']}"
            add("storage-lease-expired", path, f"lease {when}; {lease_clause(rec)} ({gib(size)})")
        budget = storage_host.budget_bytes(rec)
        if isinstance(budget, str):
            add("storage-bad-record", path, budget)
        elif budget is not None and size > budget:
            add(
                "storage-over-budget",
                path,
                f"{gib(size)} used, over its budget of {gib(budget)} by {gib(size - budget)}",
            )
        external = str(rec.get("record", "")).startswith("external:")
        own_rules = path in storage_host.SCHEDULER  # `runs/`, `envs/`: `clean` bounds them
        if kind == "keep" and not external and not own_rules:
            recorded = rec.get("size_gib")
            if budget is None and not rec.get("versions") and not on_drive:
                add(
                    "storage-keep-unbounded",
                    path,
                    "keep on a host with neither budget_gib nor versions: file it on Drive, then "
                    f"make it a cache or a checkout ({gib(size)})",
                )
            if isinstance(recorded, int | float) and size > 2 * recorded * 2**30:
                add(
                    "storage-keep-grown",
                    path,
                    f"{gib(size)}, past twice its recorded size_gib {recorded:g}: look inside",
                )
    return out


def closed_tickets(repo: Repo) -> Callable[[str], bool]:
    folder = repo.root / ".devnotes" / "tickets" / "closed"
    names = [p.name for p in folder.iterdir()] if folder.is_dir() else []
    return lambda ticket: any(n.startswith(ticket) for n in names)


# --- the rows: a host, Colab's mount, or rclone ------------------------------------------------


def send_helper(sess: Session, folder: str) -> str:
    q = shlex.quote
    body = Path(storage_host.__file__).read_bytes()
    sess.remote.send(f"mkdir -p {q(folder)} && cat > {q(folder + '/' + HELPER)}", body)
    return f"{folder}/{HELPER}"


def run_helper(sess: Session, tool_dir: str, *args: str) -> Any:
    helper = send_helper(sess, tool_dir)
    rc, out = sess.run(f"python3 {' '.join(shlex.quote(a) for a in (helper, *args))}", 1800)
    if rc != 0:
        die(f"the storage walk failed ({rc}): {out.strip()[-300:]}")
    return json.loads(out)


def rclone_rows(spec: str) -> list[dict[str, Any]]:
    """The rows of a Drive folder read from the Mac over rclone (`drive_check.scan`)."""
    return drive_check.scan(spec).rows


@dataclass(frozen=True)
class Volume:
    label: str  # what the report names
    root: str
    sess: Session | None  # None: rclone from the Mac


def volume(
    repo: Repo, host: str | None, gdrive: str | None, remote: Remote | None = None
) -> Volume:
    """The host's repo folder; with `gdrive` the repo's Drive folder: Colab's mount on a Colab
    host, else rclone from the Mac, through this machine's own login (`drive_check.mac_spec`),
    never the host's. A `gdrive` spec is used as written."""
    conf = repo.host(host)
    if gdrive:
        return Volume("Drive", gdrive.rstrip("/"), None)
    if gdrive is not None:
        if conf.is_colab and conf.gdrive_mount:
            from .envs import host_remote

            target = gdrive_target(repo, conf, "")
            sess = Session(
                repo.state, f"host-{conf.name}-storage", remote or host_remote(repo, conf)
            )
            return Volume(f"Drive on {conf.name}", str(target.mounted_path), sess)
        return Volume("Drive", drive_check.mac_spec(repo), None)
    if conf.is_colab:
        die(f"{conf.name} is a Colab VM, thrown away with its session: use --gdrive for its Drive")
    sess = Session(repo.state, f"host-{conf.name}-storage", remote or conf.remote())
    return Volume(conf.name, conf.root.rstrip("/"), sess)


def rows_of(vol: Volume, conf: Host) -> list[dict[str, Any]]:
    if vol.sess is None:
        return rclone_rows(vol.root)
    return run_helper(vol.sess, f"{conf.root.rstrip('/')}/envs/.tool", "rows", vol.root)


# --- report and fix ----------------------------------------------------------------------------


ROWS_SHOWN = 25
PER_RULE = 12


def report_text(vol: Volume, rows: list[dict[str, Any]], found: list[Finding]) -> str:
    total = sum(r["bytes"] for r in rows)
    red = sum(f.severity == "red" for f in found)
    lines = [
        f"storage on {vol.label} ({vol.root}): {len(rows)} folder(s), {gib(total)}; "
        f"{red} red, {len(found) - red} warning(s)"
    ]
    ordered = sorted(rows, key=lambda r: -r["bytes"])
    for r in ordered[:ROWS_SHOWN]:
        rec = r.get("record") or {}
        kind = rec.get("designation") or r["kind"]
        budget = storage_host.budget_bytes(rec) if rec else None
        extra = f"  budget {gib(budget)}" if isinstance(budget, float) else ""
        until = (rec.get("lease") or {}).get("until")
        extra += f"  lease {until}" if until else ""
        lines.append(f"  {gib(r['bytes']):>10}  {kind:<12} {r['path']}{extra}")
    if rest := ordered[ROWS_SHOWN:]:
        lines.append(f"  +{len(rest)} smaller folder(s), {gib(sum(r['bytes'] for r in rest))}")
    sizes = {r["path"]: r["bytes"] for r in rows}
    shown: dict[str, int] = {}
    order = sorted(
        found, key=lambda f: (f.severity != "red", f.rule, -sizes.get(f.path, 0), f.path)
    )
    for f in order:
        shown[f.rule] = shown.get(f.rule, 0) + 1
        if shown[f.rule] <= PER_RULE:
            mark = "RED" if f.severity == "red" else "WARN"
            lines.append(f"{mark} {f.rule}: {f.path}: {f.message}")
    for rule, count in shown.items():
        if count > PER_RULE:
            lines.append(f"  +{count - PER_RULE} more {rule} (--json lists all)")
    return "\n".join(lines)


def held_lines(vol: Volume) -> list[str]:
    """The holds in force on a host."""
    assert vol.sess is not None
    found = holds.read(vol.sess, vol.root)
    if found is None:
        return ["HOLD: the holds cannot be read"]
    return [f"HOLD {h.line()}" for h in found]


def drive_lines(
    found: drive_check.Scan, account: dict[str, int] | None, rows_found: list[Finding]
) -> str:
    """What the Drive report says above its folders."""
    late = {f.path for f in rows_found if f.rule == "storage-lease-expired"}
    outputs = [r for r in found.rows if r["path"] in late and r["path"].startswith("jobs/")]
    return "\n".join(
        [
            drive_check.account_line(account),
            f"repo total: {gib(found.total)} of a {gib(drive_check.budget(found))} budget",
            f"job outputs past their lease: {len(outputs)} folder(s), "
            f"{gib(sum(r['bytes'] for r in outputs))}",
        ]
    )


def fix_targets(vol: Volume, conf: Host, rows: list[dict[str, Any]], today: str) -> list[Target]:
    """Expired scratch, and the prune plan of every cache over budget."""
    assert vol.sess is not None
    out: list[Target] = []
    for r in rows:
        rec = r.get("record") or {}
        full = f"{vol.root}/{r['path']}"
        until = (rec.get("lease") or {}).get("until")
        if (
            rec.get("designation") == "scratch"
            and until
            and until < today
            and rec.get("record") != "this"
        ):
            out.append(Target(full, f"scratch lease ended {until}", r["bytes"]))
        budget = storage_host.budget_bytes(rec) if rec else None
        if rec.get("designation") == "cache" and isinstance(budget, float) and r["bytes"] > budget:
            tool = f"{conf.root.rstrip('/')}/envs/.tool"
            for u in run_helper(vol.sess, tool, "plan-prune", full, f"{budget:.0f}"):
                why = f"cache {r['path']} over its budget of {gib(budget)}: oldest unused first"
                out.append(Target(u["path"], why, int(u["bytes"])))
    return out


def storage(
    repo: Repo,
    host: str | None = None,
    gdrive: str | None = None,
    fix: bool = False,
    dry_run: bool = False,
    as_json: bool = False,
    remote: Remote | None = None,
    force: bool = False,
) -> int:
    """Report (and with `fix`, repair) one volume; exit 1 when the report had a red finding."""
    conf = repo.host(host)
    vol = volume(repo, host, gdrive, remote)
    today = time.strftime("%Y-%m-%d")
    seen = drive_check.scan(vol.root) if vol.sess is None else None
    rows = seen.rows if seen else rows_of(vol, conf)
    found = findings(rows, today, closed_tickets(repo), on_drive=gdrive is not None)
    account = drive_check.about(vol.root) if seen else None
    head = drive_lines(seen, account, found) if seen else ""
    if seen:
        found += [Finding(*f) for f in drive_check.extra_findings(seen)]
    if as_json:
        print(
            json.dumps(
                {
                    "volume": vol.label,
                    "root": vol.root,
                    "rows": rows,
                    "findings": [asdict(f) for f in found],
                    **({"account": account, "total": seen.total} if seen else {}),
                },
                indent=2,
            )
        )
    else:
        text = report_text(vol, rows, found).split("\n", 1)
        held = held_lines(vol) if gdrive is None else []
        print("\n".join([text[0], *([head] if head else []), *text[1:], *held]))
    failed = 0
    if fix:
        if gdrive:
            say("drive fix: --fix works on the repo's own folder only: leave SPEC out")
        elif seen:
            failed = drive_fix.fix(repo, seen, dry_run, force)
        elif gdrive is not None:
            say("drive fix: run it from this Mac, not through a Colab mount")
        else:
            assert vol.sess is not None
            targets = fix_targets(vol, conf, rows, today)
            if not targets:
                say("nothing to fix: no cache over budget, no scratch past its lease")
            else:
                safe_delete(vol.sess, conf, targets, dry_run, who="storage --fix")
    return 1 if failed or any(f.severity == "red" for f in found) else 0


def report_after_job(repo: Repo, host: str | None, remote: Remote | None = None) -> None:
    """The report's summary and red lines after a job (no fix); never fatal, Colab skipped."""
    try:
        conf = repo.host(host)
        if conf.is_colab:
            return
        vol = volume(repo, host, None, remote)
        rows = rows_of(vol, conf)
        found = findings(rows, time.strftime("%Y-%m-%d"), closed_tickets(repo))
        text = report_text(vol, rows, found).splitlines()
        say(text[0])
        for line in [x for x in text if x.startswith("RED ")][:10]:
            say(line)
    except (Exception, SystemExit) as e:
        say(f"storage report after the job skipped: {type(e).__name__}: {e}")
