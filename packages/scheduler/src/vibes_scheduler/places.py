"""`vibes-scheduler places`: one table of every place this repo keeps bytes, so growth shows
(docs/storage.md#places-places).

This Mac's `.local`, each host of the hosts file that answers, and every repo's folder on Drive:
used, budget, the change since the last run of this command (kept in `<state>/places.json`) and
the three biggest folders; then the holds in force, and last the places over budget or grown by
more than `GROWTH_GIB` in a week. A place that does not answer is a line, not a failure. It only
reads.
"""

from __future__ import annotations

import json
import time
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from vibes_store.cache_base import Cache
from vibes_store.cache_evict import status as cache_status
from vibes_store.errors import StoreError
from vibes_store.homes import Homes, HomesError

from . import drive_check, holds, processes, quota, storage_host
from .repo import Host, Repo
from .ssh import Remote, Session

HISTORY = "places.json"
KEEP = 200  # checks kept
GROWTH_GIB = 20  # in a week: worth a line
WEEK_S = 7 * 86400
GIB = 2**30


@dataclass(frozen=True)
class Place:
    name: str
    used: int | None = None  # None: could not be read
    budget: int | None = None
    biggest: tuple[tuple[str, int], ...] = ()
    note: str = ""


def top_three(found: quota.Usage, own: bool) -> tuple[tuple[str, int], ...]:
    return tuple((path, size) for path, size, _ in found.biggest(3, own))


def mac(repo: Repo) -> Place:
    """This machine's `.local`, its budget from `.local/asset.json`."""
    name, folder = f"Mac .local {repo.label}", repo.root / ".local"
    if not folder.is_dir():
        return Place(name, 0, note="no .local folder")
    done = processes.runner.run(
        ["du", "-k", "-d", "2", str(folder)], capture_output=True, text=True, check=False
    )
    lines = [x.partition("\t") for x in (done.stdout or "").splitlines()]
    listing = "\n".join(
        f"{kib}\t{'.' if path == str(folder) else path.removeprefix(f'{folder}/')}"
        for kib, _, path in lines
    )
    found = quota.parse_usage(listing)
    if not found.total:
        return Place(name, note=f"du failed (exit {done.returncode})")
    record = folder / "asset.json"
    rec = storage_host.parse_record(record.read_text()) if record.is_file() else None
    budget = storage_host.budget_bytes(rec) if isinstance(rec, dict) else None
    limit = int(budget) if isinstance(budget, float) else None
    return Place(name, found.total, limit, top_three(found, False))


def gib_bytes(n: float | None) -> int | None:
    return None if n is None else int(n * GIB)


Wanted = dict[tuple[str, str], tuple[Repo, Host, int | None, bool]]  # (ssh, folder) -> row


def folders(repos: Sequence[Repo]) -> Wanted:
    """The folders to measure: each repo's whole `host_root`, and its own folder when that is a
    different one. A Colab VM or a booked pod keeps nothing; a `local` host is in `.local`."""
    wanted: Wanted = {}
    for repo in repos:
        for name, entry in repo.hosts().get("hosts", {}).items():
            if entry.get("kind") in ("colab", "local", "runpod"):
                continue
            conf = repo.host(name)
            root = conf.root.rstrip("/")
            whole, mine = gib_bytes(conf.host_budget_gib), gib_bytes(conf.budget_gib)
            if root == conf.host_root:
                wanted.setdefault((conf.ssh, root), (repo, conf, whole or mine, False))
            else:
                wanted.setdefault((conf.ssh, conf.host_root), (repo, conf, whole, False))
                wanted[(conf.ssh, root)] = (repo, conf, mine, True)
    return wanted


def hosts(
    repos: Sequence[Repo], remote_for: Callable[[Host], Remote]
) -> tuple[list[Place], list[str]]:
    """A row per folder of `folders`, named `<host>:<folder>`, and the holds in force there."""

    def measure(
        item: tuple[tuple[str, str], tuple[Repo, Host, int | None, bool]],
    ) -> tuple[Place, list[str]]:
        (_, top), (repo, conf, budget, own) = item
        label = f"{conf.name}:{top.rsplit('/', 1)[-1]}"
        sess = Session(repo.state, f"host-{conf.name}-places", remote_for(conf))
        try:
            found = quota.usage(sess, top)
            if found is None:
                return Place(label, budget=budget, note=f"unreachable, or no {top}"), []
            held = [h.line() for h in holds.read(sess, top) or []]
        except (Exception, SystemExit) as e:
            return Place(label, budget=budget, note=f"unreachable: {type(e).__name__}"), []
        used = found.mine if own else found.total
        return Place(label, used, budget, top_three(found, own)), held

    with ThreadPoolExecutor(max_workers=4) as pool:
        measured = list(pool.map(measure, folders(repos).items()))
    return [p for p, _ in measured], sorted({line for _, held in measured for line in held})


def drive(repo: Repo) -> list[Place]:
    """Every repo's folder under `projects/` from one listing, then the account."""
    spec = drive_check.mac_spec(repo)
    folder = repo.drive_folder
    if "/" in folder and spec.endswith(folder):  # list the folder above: every repo at once
        spec, above = spec.removesuffix(folder) + folder.rsplit("/", 1)[0], True
    else:
        above = False
    try:
        entries = drive_check.listing(spec)
    except (Exception, SystemExit) as e:
        return [Place("Drive", note=f"unreachable: {e}")]
    sizes: dict[str, dict[str, int]] = {}
    for f in entries:
        if f.get("IsDir"):
            continue
        parts = f["Path"].split("/")
        repo_name = parts.pop(0) if above and len(parts) > 1 else repo.label
        top = "/".join(parts[:2] if len(parts) > 2 else parts[:1])
        kids = sizes.setdefault(repo_name, {})
        kids[top] = kids.get(top, 0) + max(0, f.get("Size", 0))
    out = [
        Place(
            f"Drive projects/{name}" if above else f"Drive {folder}",
            sum(kids.values()),
            drive_check.REPO_BUDGET_GIB * GIB,
            tuple(sorted(kids.items(), key=lambda kv: -kv[1])[:3]),
        )
        for name, kids in sorted(sizes.items())
    ]
    info = drive_check.about(spec)
    if info and "used" in info:
        note = f"{(info.get('trashed') or 0) / GIB:.1f} GiB of it in the trash"
        out.append(Place("Drive account", info["used"], info.get("total"), note=note))
    return out


def size(n: int | None) -> str:
    return "-" if n is None else f"{n / GIB:.1f}"


def change(place: Place, before: dict[str, int]) -> str:
    if place.used is None or place.name not in before:
        return "-"
    return f"{(place.used - before[place.name]) / GIB:+.1f}"


def table(places: list[Place], before: dict[str, int]) -> str:
    rows = [("place", "used GiB", "budget", "change", "biggest three")]
    for p in places:
        big = ", ".join(f"{path} {size(n)}" for path, n in p.biggest)
        over = " OVER" if p.used and p.budget and p.used > p.budget else ""
        tail = "; ".join(x for x in (big, p.note) if x)
        rows.append((p.name, size(p.used), size(p.budget) + over, change(p, before), tail))
    widths = [max(len(r[i]) for r in rows) for i in range(4)]
    return "\n".join(
        "  ".join(
            [r[0].ljust(widths[0]), *(r[i].rjust(widths[i]) for i in (1, 2, 3)), r[4]]
        ).rstrip()
        for r in rows
    )


def history(repo: Repo) -> list[dict[str, object]]:
    try:
        return json.loads((repo.state / HISTORY).read_text())["checks"]
    except (OSError, ValueError, KeyError):
        return []


def stamp(check: dict[str, object]) -> float:
    return time.mktime(time.strptime(str(check["at"]), "%Y-%m-%dT%H:%M"))


def verdict(found: list[Place], checks: list[dict[str, object]], now: float) -> str:
    """The last line: what is over budget, and what grew past `GROWTH_GIB` since a week ago (or
    since the first check that read it, when that is younger)."""
    over, grown = [], []
    for p in found:
        if p.used is None:
            continue
        if p.budget and p.used > p.budget:
            over.append(f"{p.name} by {size(p.used - p.budget)} GiB")
        base: int | None = None
        for check in checks:  # oldest first: the latest one a week old, else the first
            used = check.get("used")
            if isinstance(used, dict) and p.name in used:
                if base is None or stamp(check) <= now - WEEK_S:
                    base = used[p.name]
        if base is not None and p.used - base > GROWTH_GIB * GIB:
            grown.append(f"{p.name} by {size(p.used - base)} GiB")
    said = [f"over budget: {', '.join(over)}"] if over else []
    said += [f"grew over {GROWTH_GIB} GiB in a week: {', '.join(grown)}"] if grown else []
    return "ATTENTION " + "; ".join(said) if said else "OK: nothing over budget or growing fast"


def unfiled(repo: Repo) -> str | None:
    """A repo with a fetch cache: what in it is nowhere else yet (vibes-store docs/cache.md)."""
    try:
        if Homes.load(repo.root).cache is None:
            return None
        now = cache_status(Cache(repo.root))
    except (StoreError, HomesError, OSError):
        return None  # no declaration here; `status` in the repo says what is wrong
    changed = getattr(now, "changed_bytes", 0)  # an older vibes-store has none
    return (
        f"CACHE {repo.label}: {size(now.only_here_bytes)} GiB unfiled, {size(changed)} GiB changed"
    )


def places(
    repo: Repo, remote_for: Callable[[Host], Remote] = Host.remote, others: Sequence[Repo] = ()
) -> int:
    repos = [repo, *others]
    with ThreadPoolExecutor(max_workers=3) as pool:
        on_mac = [pool.submit(mac, r) for r in repos]
        on_hosts = pool.submit(hosts, repos, remote_for)
        on_drive = pool.submit(drive, repo)
        rows, held = on_hosts.result()
        found = [*(f.result() for f in on_mac), *rows, *on_drive.result()]
    checks = history(repo)
    before: dict[str, int] = {}
    for check in checks:  # each place's latest earlier value, however old
        used = check.get("used")
        if isinstance(used, dict):
            before.update(used)
    print(table(found, before))
    for line in held:
        print(f"HOLD {line}")
    for said in filter(None, map(unfiled, repos)):
        print(said)
    if checks:
        print(f"change is since the last check that read the place (latest {checks[-1]['at']})")
    print(verdict(found, checks, time.time()))
    checks.append({
        "at": time.strftime("%Y-%m-%dT%H:%M"),
        "used": {p.name: p.used for p in found if p.used is not None},
    })  # fmt: skip
    repo.state.mkdir(parents=True, exist_ok=True)
    (repo.state / HISTORY).write_text(json.dumps({"checks": checks[-KEEP:]}, indent=1) + "\n")
    return 0
