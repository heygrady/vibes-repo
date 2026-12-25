"""The Drive half of the storage doctor, read from the Mac over rclone (docs/storage.md).

One `rclone lsjson -R --fast-list` of the repo's folder answers everything: the rows, folders or
files that share a name, old versions of a product and the total; one `rclone copy` of the
`asset.json` files runs beside it. It reports and never changes Drive.
"""

from __future__ import annotations

import json
import re
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import processes, storage_host
from .log import die
from .repo import Repo

REPO_BUDGET_GIB = 1024  # a question, not a wall (vibes-repo ADR 0006)
NUMBERED = re.compile(r"^(?P<stem>.+?)[-_][rvs](?P<n>\d+)[a-z]?$")
PLAIN = re.compile(r"^v\d+(\.\w+)*$")
STAMPED = re.compile(r"^([0-9a-f]{12}|\d{4}-\d{2}-\d{2}|\d{8}T\d{6}Z)$")
NOT_PRODUCTS = ("jobs", "expired")  # trials and set-aside folders: leases cover them

Finding = tuple[str, str, str, str]  # rule, severity, path, message


def gib(n: float) -> str:
    return f"{n / 2**30:.1f} GiB"


def mac_spec(repo: Repo) -> str:
    """The repo's Drive folder as this machine's login spells it. The login is the `local` host
    entry's `rclone_remote` (else `gdrive`). A `drive_root` there says where it starts; with none,
    it is started at My Drive itself (`root_folder_id=root`), so the remote's own setting, which
    may be inside one repo's folder, never decides the path."""
    hosts = repo.hosts().get("hosts", {}).values()
    local = next((h for h in hosts if h.get("kind") == "local"), {})
    remote = str(local.get("rclone_remote") or "gdrive").rstrip(":")
    start = str(local.get("drive_root") or "").strip().strip("/")
    folder = repo.drive_folder
    if start:
        if folder != start and not folder.startswith(start + "/"):
            die(
                f"the local host's `drive_root` is {start!r} and {folder} is not under it: name a "
                "`rclone_remote` that starts at My Drive and drop `drive_root` (hosts.json)"
            )
        return f"{remote}:{folder.removeprefix(start).strip('/')}"
    if "root_folder_id=" not in remote:
        remote += ",root_folder_id=root"
    return f"{remote}:{folder}"


def join(spec: str, path: str) -> str:
    if not path:
        return spec
    return f"{spec}{path}" if spec.endswith(":") else f"{spec}/{path}"


def rclone(*args: str) -> tuple[int, str, str]:
    done = processes.runner.run(["rclone", *args], capture_output=True, text=True, check=False)
    err = done.stderr
    return done.returncode, done.stdout or "", err if isinstance(err, str) else ""


def listing(spec: str) -> list[dict[str, Any]]:
    """Every file and folder under `spec`, listed once."""
    rc, out, err = rclone("lsjson", "-R", "--fast-list", "--no-mimetype", spec)
    if rc == 0:
        return json.loads(out)
    if "directory not found" in err:
        die(
            f"no Drive folder at {spec}. Run `storage --gdrive` with no SPEC: it starts the login "
            "at My Drive, where a bare `gdrive:` may start inside one repo's folder. If this "
            "login cannot see My Drive (drive.file or a service account), give hosts.json a "
            "`local` host with an `rclone_remote` that can (and `drive_root`, the folder it "
            "starts in)"
        )
    die(f"rclone could not list {spec}: {err.strip()[-300:] or f'exit {rc}'}")


@dataclass(frozen=True)
class Scan:
    spec: str
    entries: list[dict[str, Any]]
    records: dict[str, str]  # folder (`""` the top) -> its asset.json text
    rows: list[dict[str, Any]]

    @property
    def total(self) -> int:
        return sum(max(0, e.get("Size", 0)) for e in self.entries if not e.get("IsDir"))


def read_records(spec: str) -> dict[str, str]:
    """Every `asset.json` under `spec`, by its folder, fetched by one rclone."""
    with tempfile.TemporaryDirectory(prefix="vibes-records-") as folder:
        rc, _, err = rclone(
            "copy", spec, folder, "--include", "asset.json", "--fast-list", "--transfers", "16"
        )
        if rc != 0:
            die(f"rclone could not read the records of {spec}: {err.strip()[-300:] or rc}")
        return storage_host.walk_records(Path(folder))


def scan(spec: str) -> Scan:
    with ThreadPoolExecutor(max_workers=2) as pool:  # two walks of Drive, at once
        listed, fetched = pool.submit(listing, spec), pool.submit(read_records, spec)
        entries = listed.result()
        records = fetched.result()
    files = [e for e in entries if not e.get("IsDir")]
    sizes: dict[str, int] = {}
    kids: dict[str, set[tuple[str, bool]]] = {}
    for f in files:
        parts, size = f["Path"].split("/"), max(0, f.get("Size", 0))  # a Google doc says -1
        for i in range(len(parts)):
            rel = "/".join(parts[:i])
            sizes[rel] = sizes.get(rel, 0) + size
            kids.setdefault(rel, set()).add((parts[i], i < len(parts) - 1))
        sizes[f["Path"]] = sizes.get(f["Path"], 0) + size
    rows = storage_host.classify(
        records, lambda rel: sorted(kids.get(rel, ())), lambda rel: sizes.get(rel, 0)
    )
    return Scan(spec, entries, records, rows)


def same_names(found: Scan) -> list[Finding]:
    """Folders or files that share one name in one folder, told once at the highest level."""
    counts = Counter(e["Path"] for e in found.entries)
    folders = {e["Path"] for e in found.entries if e.get("IsDir")}
    twins = sorted(p for p, n in counts.items() if n > 1)
    tops: list[str] = []
    for path in twins:
        if not any(path.startswith(t + "/") for t in tops):
            tops.append(path)
    out = []
    for path in tops:
        inside = sum(p.startswith(path + "/") for p in twins)
        what = "folders" if path in folders else "files"
        more = f", and {inside} name(s) inside are doubled too" if inside else ""
        parent = path.rsplit("/", 1)[0] if "/" in path else ""
        out.append((
            "storage-same-name", "red", path,
            f"{counts[path]} {what} share this name{more}: a path reaches only one of them "
            f"(`rclone dedupe --dry-run {join(found.spec, parent)}` shows the merge)",
        ))  # fmt: skip
    return out


def nested_copies(found: Scan) -> list[Finding]:
    """`projects/...` inside the repo's own folder: written through a login that starts inside."""
    tops = {"/".join(e["Path"].split("/")[:2]) for e in found.entries
            if e["Path"].startswith("projects/")}  # fmt: skip
    why = "the Drive path repeated inside itself: written through a login that starts inside it"
    return [("storage-nested-copy", "red", path, why) for path in sorted(tops)]


def versions_of(parent: str, names: list[str]) -> dict[str, list[str]]:
    """The product versions among a folder's sub-folders, oldest first where the name says so."""
    groups: dict[str, list[tuple[int, str]]] = {}
    for name in names:
        if PLAIN.match(name):
            groups.setdefault("v", []).append((int(re.findall(r"\d+", name)[0]), name))
        elif STAMPED.match(name):
            groups.setdefault("@", []).append((0, name))
        elif m := NUMBERED.match(name):
            groups.setdefault(m["stem"], []).append((int(m["n"]), name))
    last = parent.rsplit("/", 1)[-1]
    for stem, members in groups.items():
        if stem in names:  # the first version carries the bare name
            members.append((0, stem))
        elif stem == "v" and last in names:
            members.append((0, last))
    return {stem: [n for _, n in sorted(members)] for stem, members in groups.items()}


def old_versions(found: Scan) -> list[Finding]:
    """A versioned product keeps the current and the previous version; older ones are named."""
    children: dict[str, set[str]] = {}
    for e in found.entries:
        if e.get("IsDir") and "/" in e["Path"]:
            parent, name = e["Path"].rsplit("/", 1)
            children.setdefault(parent, set()).add(name)
    size: Counter[str] = Counter()
    newest: dict[str, str] = {}
    for f in found.entries:
        if f.get("IsDir"):
            continue
        parts = f["Path"].split("/")
        for i in range(1, len(parts)):
            rel = "/".join(parts[:i])
            size[rel] += max(0, f.get("Size", 0))
            newest[rel] = max(newest.get(rel, ""), str(f.get("ModTime", "")))
    out = []
    for parent, names in sorted(children.items()):
        if parent.split("/")[0] in NOT_PRODUCTS:
            continue
        for stem, ordered in versions_of(parent, sorted(names)).items():
            if stem == "@":  # an id or a date says no order: the files' times do
                ordered = sorted(ordered, key=lambda n: (newest.get(f"{parent}/{n}", ""), n))
            older = ordered[:-2]
            if not older:
                continue
            held = sum(size[f"{parent}/{n}"] for n in older)
            out.append((
                "storage-old-versions", "warning", parent,
                f"{len(ordered)} versions: current {ordered[-1]}, previous {ordered[-2]}; "
                f"{len(older)} older hold {gib(held)}: {', '.join(older)}",
            ))  # fmt: skip
    return out


def budget(found: Scan) -> float:
    """The repo's budget in bytes: `budget_gib` of the folder's own record, else the default."""
    text = found.records.get("")
    rec = storage_host.parse_record(text) if text else None
    declared = storage_host.budget_bytes(rec) if isinstance(rec, dict) else None
    return declared if isinstance(declared, float) else REPO_BUDGET_GIB * 2**30


def over_budget(found: Scan) -> list[Finding]:
    limit = budget(found)
    if found.total <= limit:
        return []
    why = f"{gib(found.total)} in all, over the repo's budget_gib of {gib(limit)}"
    return [("storage-over-budget", "warning", ".", why)]


def extra_findings(found: Scan) -> list[Finding]:
    return [*over_budget(found), *same_names(found), *nested_copies(found), *old_versions(found)]


def about(spec: str) -> dict[str, int] | None:
    """The account's used, free and trashed bytes, or None when the login cannot say."""
    rc, out, _ = rclone("about", spec.split(":", 1)[0] + ":", "--json")
    try:
        return json.loads(out) if rc == 0 else None
    except ValueError:
        return None


def account_line(info: dict[str, int] | None) -> str:
    if not info:
        return "account: this login cannot say what is used"
    parts = [f"{gib(info[k])} {k}" for k in ("used", "free", "trashed") if k in info]
    return f"account: {', '.join(parts)} (trash counts until Drive empties it, 30 days)"
