"""Disk budgets on a job host (docs/disk-budget.md#host-budgets): `budget_gib` for this repo's
folder, `host_budget_gib` for everything under `host_root`.

Over a budget, the pass after each job clears practice runs and expired scratch, then the least
recently used caches. Still over, `run` refuses a new full run for the repo and names the biggest
folders; smokes and burn-ins still go. Nothing whose record says its only copy is there is ever
evicted.
"""

from __future__ import annotations

import json
import shlex
import time
from collections.abc import Sequence
from dataclasses import dataclass

from .log import die, say
from .repo import Host, Repo
from .retention import clean_old, list_runs, parse_age
from .safe_delete import Target, gib, safe_delete
from .ssh import Remote, Session
from .storage_host import parse_record

GIB = 2**30
GRACE_DAYS = 3  # from the first time a budget is seen exceeded to the first refusal
SINCE = "over-budget.json"
RECORDS = "@@records"


@dataclass(frozen=True)
class Usage:
    total: int  # bytes under the folder
    folders: dict[str, int]  # the biggest units, relative to it
    sole: frozenset[str]  # folders whose record says the only copy is there
    other: frozenset[str]  # another repo's folders (an `external:` record at the top)

    @property
    def mine(self) -> int:
        """The total less the other repos' folders."""
        return self.total - sum(v for k, v in self.folders.items() if k.split("/")[0] in self.other)

    def biggest(self, count: int, own: bool = False) -> list[tuple[str, int, bool]]:
        """(folder, bytes, only copy here), biggest first; `own` leaves other repos' out."""
        found = [
            (k, v, self.is_sole(k))
            for k, v in self.folders.items()
            if not (own and k.split("/")[0] in self.other)
        ]
        return sorted(found, key=lambda f: -f[1])[:count]

    def is_sole(self, folder: str) -> bool:
        return any(
            folder == s or folder.startswith(s + "/") or s.startswith(folder + "/")
            for s in self.sole
        )


def parse_usage(out: str) -> Usage:
    """`du -k -d 2` lines (the top is `.`), then `@@records` and one `path<TAB>json` a line."""
    sizes: dict[str, int] = {}
    listing, _, records = out.partition(RECORDS)
    for line in listing.splitlines():
        kib, _, path = line.partition("\t")
        if kib.isdigit() and path:
            sizes[path.removeprefix("./")] = int(kib) * 1024
    total = sizes.pop(".", 0)
    split = {k.split("/")[0] for k in sizes if "/" in k}
    folders = {k: v for k, v in sizes.items() if "/" in k or k not in split}
    sole, other = set(), set()
    for line in records.splitlines():
        path, _, text = line.partition("\t")
        folder = path.removeprefix("./").removesuffix("asset.json").rstrip("/")
        rec = parse_record(text) if text else None
        if not folder or not isinstance(rec, dict):
            continue
        if rec.get("record") == "this":
            sole.add(folder)
        elif str(rec.get("record", "")).startswith("external:") and "/" not in folder:
            other.add(folder)
    return Usage(total, folders, frozenset(sole), frozenset(other))


def usage_script(top: str) -> str:
    return (
        f"cd {shlex.quote(top)} || exit 3; du -k -d 2 . 2>/dev/null; echo {RECORDS}; "
        "find . -maxdepth 4 -name asset.json ! -path '*/*venv*/*' 2>/dev/null | "
        "while read -r f; do printf '%s\\t' \"$f\"; tr -d '\\n' < \"$f\"; echo; done"
    )


def usage(sess: Session, top: str) -> Usage | None:
    rc, out = sess.run(usage_script(top), 900)
    return parse_usage(out) if rc == 0 else None


@dataclass(frozen=True)
class Over:
    what: str  # which budget, for the message
    used: int
    budget: int
    top: str
    found: Usage
    own: bool  # list only this repo's folders


def over_budget(sess: Session, conf: Host) -> list[Over]:
    """The budgets this repo's host entry names that are exceeded now."""
    out: list[Over] = []
    seen: dict[str, Usage] = {}

    def measure(top: str) -> Usage:
        if top not in seen:
            found = usage(sess, top)
            if found is None:
                die(f"cannot measure {top} on {conf.name}: its budget is not checked, stopping")
            seen[top] = found
        return seen[top]

    if conf.budget_gib is not None:
        found = measure(conf.root.rstrip("/"))
        budget = int(conf.budget_gib * GIB)
        if found.mine > budget:
            what = "this repo's budget_gib"
            out.append(Over(what, found.mine, budget, conf.root.rstrip("/"), found, True))
    if conf.host_budget_gib is not None:
        found = measure(conf.host_root)
        budget = int(conf.host_budget_gib * GIB)
        if found.total > budget:
            out.append(Over("host_budget_gib", found.total, budget, conf.host_root, found, False))
    return out


def budgeted(conf: Host) -> bool:
    return not conf.is_colab and (conf.budget_gib is not None or conf.host_budget_gib is not None)


def cache_targets(
    repo: Repo, conf: Host, sess: Session, excess: int, remote: Remote | None
) -> list[Target]:
    """The least recently written units of this repo's caches, as many as make up `excess`.
    None while any run on the host is active (it may be reading one). A cache is a folder with a
    `cache` record, a `rebuild` and another record than `this`."""
    from .storage import rows_of, run_helper, volume

    slurm = not conf.is_detached
    runs = list_runs(
        sess, conf.root, conf.path, parse_age(conf.retention), slurm=slurm, local=conf.is_local
    )
    busy = runs is None or any(r.state == "active" for r in runs)
    if slurm and not busy:  # the other repos' jobs share the host's caches
        rc, queued = sess.run(f"export PATH={':'.join(conf.path)}:$PATH; squeue -h -o %i", 30)
        busy = rc != 0 or bool(queued.strip())
    if busy:
        say(f"caches on {conf.name} not evicted: a job is queued or running there")
        return []
    vol = volume(repo, conf.name, None, remote)
    assert vol.sess is not None  # a host, never Drive
    tool = f"{conf.root.rstrip('/')}/envs/.tool"
    units: list[tuple[float, str, int, str]] = []
    for r in rows_of(vol, conf):
        rec = r.get("record") or {}
        if (
            rec.get("designation") != "cache"
            or not rec.get("rebuild")
            or rec.get("record") == "this"
        ):
            continue
        for u in run_helper(vol.sess, tool, "plan-prune", f"{vol.root}/{r['path']}", "0"):
            units.append((u["newest"], u["path"], int(u["bytes"]), r["path"]))
    out: list[Target] = []
    for _, path, size, cache in sorted(units):
        if excess <= 0:
            break
        why = f"over the disk budget: least recently used part of cache {cache}"
        out.append(Target(path, why, size))
        excess -= size
    return out


def relieve(
    repo: Repo, conf: Host, sess: Session, remote: Remote | None = None, dry_run: bool = False
) -> list[Over]:
    """Bring an over-budget repo down as far as policy allows; what is still over."""
    from .storage import fix_targets, rows_of, volume

    if not over_budget(sess, conf):
        return []
    clean_old(repo, conf.retention, conf.name, remote, dry_run)
    vol = volume(repo, conf.name, None, remote)
    today = time.strftime("%Y-%m-%d")
    if targets := fix_targets(vol, conf, rows_of(vol, conf), today):
        safe_delete(sess, conf, targets, dry_run, who="budget")
    left = over_budget(sess, conf)
    if left:
        excess = max(o.used - o.budget for o in left)
        if targets := cache_targets(repo, conf, sess, excess, remote):
            safe_delete(sess, conf, targets, dry_run, who="budget")
            left = over_budget(sess, conf)
    return left


def story(conf: Host, over: Sequence[Over]) -> str:
    """What is over, by how much, and the five biggest folders."""
    lines = []
    for o in over:
        lines.append(
            f"{o.top} on {conf.name} holds {gib(o.used)}, over {o.what} of {gib(o.budget)}"
        )
        for path, size, sole in o.found.biggest(5, o.own):
            note = "  (only copy is here: file it on Drive first, never delete it)" if sole else ""
            lines.append(f"    {gib(size):>10}  {path}{note}")
    return "\n".join(lines)


def over_since(repo: Repo, host: str, over: bool) -> float | None:
    """When this host was first seen over budget (kept in `<state>/over-budget.json`); a host
    back under budget is forgotten."""
    path = repo.state / SINCE
    try:
        seen = json.loads(path.read_text())
    except (OSError, ValueError):
        seen = {}
    if over:
        seen.setdefault(host, time.time())
    elif host not in seen:
        return None
    else:
        del seen[host]
    repo.state.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(seen) + "\n")
    return seen.get(host)


def refusal_date(first: float) -> str:
    return time.strftime("%Y-%m-%d %H:%M", time.localtime(first + GRACE_DAYS * 86400))


def relieve_if_over(repo: Repo, host: str | None, remote: Remote | None = None) -> None:
    """The pass after a job: nothing without a budget; says what is still over."""
    conf = repo.host(host)
    if not budgeted(conf):
        return
    sess = Session(repo.state, f"host-{conf.name}-budget", remote or conf.remote())
    left = relieve(repo, conf, sess, remote)
    first = over_since(repo, conf.name, bool(left))
    if first is not None:
        say(
            f"WARNING: still over budget; new full runs are refused from {refusal_date(first)}\n"
            f"{story(conf, left)}"
        )


def gate(repo: Repo, conf: Host, mode: str, remote: Remote) -> None:
    """Before a submit: a full run is refused when the repo stays over a budget on this host,
    `GRACE_DAYS` after it was first seen over; until then it warns."""
    if mode != "full" or not budgeted(conf):
        return
    sess = Session(repo.state, f"host-{conf.name}-budget", remote)
    left = relieve(repo, conf, sess, remote)
    first = over_since(repo, conf.name, bool(left))
    if first is None:
        return
    if time.time() < first + GRACE_DAYS * 86400:
        say(
            f"WARNING: over budget: this full run goes, and from {refusal_date(first)} they are "
            f"refused\n{story(conf, left)}"
        )
    else:
        die(
            f"no new full run: {story(conf, left)}\n"
            "Smokes and burn-ins still run. File a folder on Drive and remove it "
            "(`vibes-scheduler host rm`), or raise the budget in hosts.json on purpose"
        )
