"""The storage doctor's host side (docs/storage.md): walk a repo's folder on a
host or a Drive mount, read every `asset.json`, and list each folder the policy sees.

Stdlib only, no package imports: the launcher stages this file on the host as
`vibes_storage_host.py` and runs it with the host's `python3`; the launcher and its tests import
it too, and the rclone walk (Drive from the Mac) feeds the same `classify`.

- `rows ROOT`: one JSON row per folder (or loose file) the policy sees: `asset` (a record),
  `scheduler` (`runs`, `envs`: the scheduler's own keep rules), `bad` (an unreadable record) or
  `undesignated` (no record, no parent record), each with its size in bytes.
- `plan-prune FOLDER BUDGET_BYTES`: the units a cache over budget loses, oldest first by the
  newest mtime inside each, until it fits.

The record contract is the Mac doctor's (`repo-doctor` `storage/asset.ts`); the host adds
`budget_gib` (a number, beside the Mac's `"budget": "10 GiB"`), `size_gib` and `versions`.
"""

from __future__ import annotations

import json
import os
import re
import stat
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

DESIGNATIONS = ("keep", "archive", "cache", "scratch", "checkout", "sync")
RECORD = re.compile(r"^(github:.+|hf:.+@.+|archive:.+|gdrive:.+|external:.+|this)$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
IGNORED = {".DS_Store", "asset.json", "AGENTS.md", "CLAUDE.md"}
CLEANUP_LOG = re.compile(r"^cleanup-.*\.txt$")  # safe delete's own logs, at the root
SCHEDULER = {  # top-level folders the scheduler keeps by its own rules
    "runs": "run folders: `clean --older-than` (the age rule) after every job",
    "envs": "job environments: `clean --envs` (the keep rule) after every job",
}
UNITS = {"mb": 1e6, "gb": 1e9, "tb": 1e12, "mib": 2**20, "gib": 2**30, "tib": 2**40}


def parse_size(text: str) -> float | None:
    """`"10 GiB"` in bytes (the Mac doctor's `parseSize`), or None."""
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(mb|gb|tb|mib|gib|tib)", text.strip(), re.I)
    return float(m[1]) * UNITS[m[2].lower()] if m else None


def parse_record(text: str) -> dict[str, Any] | str:
    """An `asset.json` as a dict, or why it is bad (the Mac doctor's `parseAsset` rules)."""
    try:
        raw = json.loads(text)
    except ValueError:
        return "asset.json is not valid JSON"
    if not isinstance(raw, dict):
        return "asset.json is not an object"
    if raw.get("designation") not in DESIGNATIONS:
        return f"designation must be one of {', '.join(DESIGNATIONS)}"
    record = raw.get("record")
    if record and not (isinstance(record, str) and RECORD.match(record)):
        kinds = "github:, hf:<repo>@<rev>, archive:, gdrive:<path>, external: or this"
        return f'record "{record}" is not {kinds}'
    verified = raw.get("verified")
    if verified and not (isinstance(verified, str) and DATE.match(verified)):
        return "verified must be a YYYY-MM-DD date"
    lease = raw.get("lease")
    if lease is not None:
        if not isinstance(lease, dict):
            return "lease must be an object"
        until = lease.get("until")
        if until and not (isinstance(until, str) and DATE.match(until)):
            return "lease.until must be a YYYY-MM-DD date"
    for key in ("budget_gib", "size_gib"):
        if key in raw and not isinstance(raw[key], int | float):
            return f"{key} must be a number of GiB"
    return raw


def only_copy(text: str) -> bool:
    """True when an `asset.json` says the folder's only copy is there (`record: this`)."""
    rec = parse_record(text)
    return isinstance(rec, dict) and rec.get("record") == "this"


def budget_bytes(rec: dict[str, Any]) -> float | None | str:
    """The record's budget in bytes (`budget_gib`, else `budget` text), None, or why it is bad."""
    if isinstance(rec.get("budget_gib"), int | float):
        return float(rec["budget_gib"]) * 2**30
    if rec.get("budget"):
        size = parse_size(str(rec["budget"]))
        return size if size is not None else f'budget "{rec["budget"]}" is not a size like "10 GiB"'
    return None


def classify(
    records: dict[str, str],
    entries: Callable[[str], list[tuple[str, bool]]],
    size: Callable[[str], int],
) -> list[dict[str, Any]]:
    """The rows the policy sees under one root. `records` maps a folder (relative, `""` the root)
    to its `asset.json` text; `entries(rel)` lists a folder's (name, is_dir); `size(rel)` is
    bytes. The root's own record is ignored (it declares the repo's share, not its contents).
    A record covers its folder; folders below it are walked only for nested records; one with an
    `external:` record belongs to someone else and is not walked. A folder with no record and a
    record somewhere below is a container: its other children must each have one."""
    above = {"/".join(p.split("/")[:i]) for p in records if p for i in range(1, p.count("/") + 1)}
    rows: list[dict[str, Any]] = []

    def row(rel: str, kind: str, **more: Any) -> None:
        rows.append({"path": rel, "kind": kind, "bytes": size(rel), **more})

    def visit(rel: str, is_dir: bool, covered: bool) -> None:
        text = records.get(rel) if is_dir else None
        top = "/" not in rel
        if text is not None:
            rec = parse_record(text)
            if isinstance(rec, str):
                row(rel, "bad", error=rec)
            else:
                row(rel, "asset", record=rec)
                if str(rec.get("record", "")).startswith("external:"):
                    return
            covered = True
        elif top and is_dir and rel in SCHEDULER:
            row(rel, "scheduler", about=SCHEDULER[rel])
            covered = True
        elif not covered and rel not in above:
            row(rel, "undesignated", file=not is_dir)
            return
        if is_dir and rel in above:
            descend(rel, covered)

    def descend(rel: str, covered: bool) -> None:
        for name, is_dir in sorted(entries(rel)):
            if name in IGNORED or (not rel and CLEANUP_LOG.match(name)):
                continue
            if is_dir or not covered:
                visit(f"{rel}/{name}" if rel else name, is_dir, covered)

    descend("", False)
    return rows


# --- a local folder (a host, or a Drive mount on Colab) ----------------------------------------


def walk_records(root: Path) -> dict[str, str]:
    """Every `asset.json` under `root` (symlinks not followed), by its folder."""
    found: dict[str, str] = {}
    for here, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if not os.path.islink(os.path.join(here, d))]
        if "asset.json" in files:
            rel = os.path.relpath(here, root)
            try:
                found["" if rel == "." else rel] = Path(here, "asset.json").read_text()
            except OSError as e:
                found["" if rel == "." else rel] = f"<unreadable: {e}>"
    return found


def tree_stats(path: Path) -> tuple[int, float]:
    """(bytes on disk, newest mtime) of a file or folder, hard links counted once, symlinks not
    followed. Pure Python, the same on a host and in a test."""
    seen: set[tuple[int, int]] = set()
    total, newest = 0, 0.0
    stack = [path]
    while stack:
        p = stack.pop()
        try:
            st = p.lstat()
        except OSError:
            continue
        newest = max(newest, st.st_mtime)
        if (st.st_dev, st.st_ino) not in seen:
            seen.add((st.st_dev, st.st_ino))
            total += getattr(st, "st_blocks", 0) * 512 or st.st_size
        if stat.S_ISDIR(st.st_mode):
            try:
                stack.extend(p.iterdir())
            except OSError:
                continue
    return total, newest


def local_entries(root: Path) -> Callable[[str], list[tuple[str, bool]]]:
    def entries(rel: str) -> list[tuple[str, bool]]:
        try:
            with os.scandir(root / rel) as it:
                return [(e.name, e.is_dir(follow_symlinks=False)) for e in it]
        except OSError:
            return []

    return entries


def local_rows(root: Path) -> list[dict[str, Any]]:
    return classify(walk_records(root), local_entries(root), lambda rel: tree_stats(root / rel)[0])


def prune_plan(folder: Path, budget: float) -> list[dict[str, Any]]:
    """What a cache over `budget` bytes loses: its children oldest first (the newest mtime inside
    each), until it fits. A child holding over half the folder with several entries (a wrapper
    such as `hub/`) is opened up instead, at most three levels down. An image shard cache (a folder
    of `segments/`, `vibes_store.image_shards`) always loses single segments, never the whole.
    Nothing that is, holds or sits in a folder whose record says `this` (the only copy) goes."""
    total = tree_stats(folder)[0]
    if total <= budget:
        return []
    units: list[tuple[Path, int, float]] = []
    sole = [folder / rel for rel, text in walk_records(folder).items() if only_copy(text)]

    def protected(unit: Path) -> bool:
        return any(unit == s or s in unit.parents or unit in s.parents for s in sole)

    def gather(d: Path, depth: int) -> None:
        for child in sorted(d.iterdir()):
            if child.name in IGNORED:
                continue
            if (child / "segments").is_dir() and not child.is_symlink():
                for seg in sorted((child / "segments").iterdir()):
                    units.append((seg, *tree_stats(seg)))
                continue
            size, newest = tree_stats(child)
            kids = list(child.iterdir()) if child.is_dir() and not child.is_symlink() else []
            if depth < 3 and size * 2 > total and len(kids) > 1:
                gather(child, depth + 1)
            else:
                units.append((child, size, newest))

    gather(folder, 1)
    out, left = [], total
    for path, size, newest in sorted((u for u in units if not protected(u[0])), key=lambda u: u[2]):
        if left <= budget:
            break
        out.append({"path": str(path), "bytes": size, "newest": newest})
        left -= size
    return out


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) == 2 and args[0] == "rows":
        print(json.dumps(local_rows(Path(args[1]))))
        return 0
    if len(args) == 3 and args[0] == "plan-prune":
        print(json.dumps(prune_plan(Path(args[1]), float(args[2]))))
        return 0
    print(
        "usage: vibes_storage_host.py rows ROOT | plan-prune FOLDER BUDGET_BYTES", file=sys.stderr
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
