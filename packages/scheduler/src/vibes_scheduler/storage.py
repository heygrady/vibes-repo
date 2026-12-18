"""`vibes-scheduler storage`: the storage doctor for a host or a Drive folder (ticket
261218-standards-remote-storage-doctor, docs/scheduler.md#storage-doctor).

The rows come from `storage_host` (staged and run on the host, or on Colab over its Drive mount)
or from rclone on the Mac (`rclone lsjson -R --files-only` sizes, `rclone cat` each record);
the findings carry the Mac doctor's rule names. `--fix` prunes caches over budget, oldest first,
and deletes scratch past its lease, both through `safe_delete`; never `keep` or `sync`.
"""

from __future__ import annotations

import json
import shlex
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

from . import processes, storage_host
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
    rows: list[dict[str, Any]], today: str, closed: Callable[[str], bool]
) -> list[Finding]:
    """The policy's findings over the rows (`closed(ticket)`: is a `lease.closes` ticket closed)."""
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
        if kind == "keep" and not external:
            recorded = rec.get("size_gib")
            if budget is None and not rec.get("versions"):
                add(
                    "storage-keep-unbounded",
                    path,
                    f"keep with neither budget_gib nor versions: nothing bounds it ({gib(size)})",
                    "warning",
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
    """The rows of a Drive folder read from the Mac: one listing, then each record."""
    done = processes.runner.run(
        ["rclone", "lsjson", "-R", "--files-only", spec], capture_output=True, text=True
    )
    if done.returncode != 0:
        die(f"rclone lsjson {spec} failed: {(done.stderr or '').strip()[-300:]}")
    files = json.loads(done.stdout or "[]")
    sizes: dict[str, int] = {}
    kids: dict[str, set[tuple[str, bool]]] = {}
    records: dict[str, str] = {}
    for f in files:
        parts = f["Path"].split("/")
        for i in range(len(parts)):
            rel = "/".join(parts[:i])
            sizes[rel] = sizes.get(rel, 0) + int(f.get("Size", 0))
            kids.setdefault(rel, set()).add((parts[i], i < len(parts) - 1))
        sizes[f["Path"]] = int(f.get("Size", 0))
        if parts[-1] == "asset.json":
            cat = processes.runner.run(
                ["rclone", "cat", f"{spec}/{f['Path']}"], capture_output=True, text=True
            )
            records["/".join(parts[:-1])] = cat.stdout if cat.returncode == 0 else "<unreadable>"
    return storage_host.classify(
        records, lambda rel: sorted(kids.get(rel, ())), lambda rel: sizes.get(rel, 0)
    )


@dataclass(frozen=True)
class Volume:
    label: str  # what the report names
    root: str
    sess: Session | None  # None: rclone from the Mac


def volume(
    repo: Repo, host: str | None, gdrive: str | None, remote: Remote | None = None
) -> Volume:
    """The host's repo folder; with `gdrive` the repo's Drive folder: Colab's mount on a Colab
    host, else rclone from the Mac (`gdrive` a spec such as `gdrive:` when the remote's root is
    already the repo folder, `""` for `<remote>:projects/<repo>`)."""
    conf = repo.host(host)
    if gdrive:
        return Volume("Drive", gdrive.rstrip("/"), None)
    if gdrive is not None:
        target = gdrive_target(repo, conf, "")
        if conf.is_colab and target.mounted_path:
            from .envs import host_remote

            sess = Session(
                repo.state, f"host-{conf.name}-storage", remote or host_remote(repo, conf)
            )
            return Volume(f"Drive on {conf.name}", target.mounted_path, sess)
        return Volume("Drive", target.rclone_spec, None)
    if conf.is_colab:
        die(f"{conf.name} is a Colab VM, thrown away with its session: use --gdrive for its Drive")
    sess = Session(repo.state, f"host-{conf.name}-storage", remote or Remote(conf.ssh))
    return Volume(conf.name, conf.root.rstrip("/"), sess)


def rows_of(vol: Volume, conf: Host) -> list[dict[str, Any]]:
    if vol.sess is None:
        return rclone_rows(vol.root)
    return run_helper(vol.sess, f"{conf.root.rstrip('/')}/envs/.tool", "rows", vol.root)


# --- report and fix ----------------------------------------------------------------------------


def report_text(vol: Volume, rows: list[dict[str, Any]], found: list[Finding]) -> str:
    total = sum(r["bytes"] for r in rows)
    red = sum(f.severity == "red" for f in found)
    lines = [
        f"storage on {vol.label} ({vol.root}): {len(rows)} folder(s), {gib(total)}; "
        f"{red} red, {len(found) - red} warning(s)"
    ]
    for r in sorted(rows, key=lambda r: -r["bytes"]):
        rec = r.get("record") or {}
        kind = rec.get("designation") or r["kind"]
        budget = storage_host.budget_bytes(rec) if rec else None
        extra = f"  budget {gib(budget)}" if isinstance(budget, float) else ""
        until = (rec.get("lease") or {}).get("until")
        extra += f"  lease {until}" if until else ""
        lines.append(f"  {gib(r['bytes']):>10}  {kind:<12} {r['path']}{extra}")
    for f in sorted(found, key=lambda f: (f.severity != "red", f.rule, f.path)):
        lines.append(f"{'RED' if f.severity == 'red' else 'WARN'} {f.rule}: {f.path}: {f.message}")
    return "\n".join(lines)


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
) -> int:
    """Report (and with `fix`, repair) one volume; exit 1 when the report had a red finding."""
    conf = repo.host(host)
    vol = volume(repo, host, gdrive, remote)
    today = time.strftime("%Y-%m-%d")
    rows = rows_of(vol, conf)
    found = findings(rows, today, closed_tickets(repo))
    if as_json:
        print(
            json.dumps(
                {
                    "volume": vol.label,
                    "root": vol.root,
                    "rows": rows,
                    "findings": [asdict(f) for f in found],
                },
                indent=2,
            )
        )
    else:
        print(report_text(vol, rows, found))
    if fix:
        if vol.sess is None or gdrive is not None:
            say("--fix on Drive is not built yet: the report is all (delete by hand with a log)")
        else:
            targets = fix_targets(vol, conf, rows, today)
            if not targets:
                say("nothing to fix: no cache over budget, no scratch past its lease")
            else:
                safe_delete(vol.sess, conf, targets, dry_run, who="storage --fix")
    return 1 if any(f.severity == "red" for f in found) else 0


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
