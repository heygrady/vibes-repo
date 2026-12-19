"""The uv workspace closure as an upload: `{"workspace": ["<uv package>", ...]}` on an upload entry.

uv itself defines the closure, so this reads what uv reads: the root `pyproject.toml`'s
`[tool.uv.workspace]` members (globs and `exclude` honoured) and `uv.lock`'s dependency edges.
An entry with `workspace` uploads, under its `root` (default the repo root):

- the root `pyproject.toml` and `uv.lock`;
- every member's `pyproject.toml` (uv opens all of them to resolve the workspace);
- `src`, `README.md` and `resources` of each member in the closure of the named packages
  (dependencies, optional dependencies and dev dependencies, every extra);
- the runtime folders the repo's `workspaceData` file (scheduler.json) lists for a package in the
  closure, for folders that are not uv members yet;
- the entry's own `paths`, which stay the extras.

A `root` with a `${...}` variable is read as the repo checkout until the variable is substituted
(`upload_root`). `exclude` defaults to `DEFAULT_EXCLUDE`. An entry without `workspace` is
untouched. `expand_upload` turns the new form into the plain one (`paths` only) that
`transfer.upload` reads.
"""

from __future__ import annotations

import json
import re
import tomllib
from pathlib import Path
from typing import Any

DEFAULT_EXCLUDE = ["__pycache__", "*.pyc", ".DS_Store", "node_modules"]
# what a closure member contributes when it exists
MEMBER_PARTS = ("src", "README.md", "resources")


def norm(name: str) -> str:
    """A package name as uv.lock spells it (PEP 503)."""
    return re.sub(r"[-_.]+", "-", name).lower()


def members(root: Path) -> dict[str, str]:
    """uv package name -> member folder (relative to root): the root pyproject's
    `[tool.uv.workspace]` `members` globs minus `exclude`, named by each member's project name."""
    conf = tomllib.loads((root / "pyproject.toml").read_text()).get("tool", {}).get("uv", {})
    ws = conf.get("workspace")
    if ws is None:
        raise ValueError(f"{root}/pyproject.toml has no [tool.uv.workspace]")
    skip = {p.relative_to(root).as_posix() for g in ws.get("exclude", []) for p in root.glob(g)}
    out: dict[str, str] = {}
    for pattern in ws.get("members", []):
        for folder in sorted(root.glob(pattern)):
            rel = folder.relative_to(root).as_posix()
            if rel in skip or not (folder / "pyproject.toml").is_file():
                continue
            data = tomllib.loads((folder / "pyproject.toml").read_text())
            out[norm(data["project"]["name"])] = rel
    return out


def closure(root: Path, names: list[str]) -> list[str]:
    """Workspace packages reachable from `names` through uv.lock, sorted. Raises `ValueError` for
    a name that is not a workspace member."""
    local = members(root)
    lock = tomllib.loads((root / "uv.lock").read_text())
    edges: dict[str, set[str]] = {}
    for pkg in lock.get("package", []):
        name = norm(pkg["name"])
        if name not in local:
            continue
        deps = {norm(d["name"]) for d in pkg.get("dependencies", [])}
        for group in ("optional-dependencies", "dev-dependencies"):
            for items in pkg.get(group, {}).values():
                deps |= {norm(d["name"]) for d in items}
        edges[name] = deps & local.keys()
    wanted = [norm(n) for n in names]
    unknown = [n for n in names if norm(n) not in local]
    if unknown:
        raise ValueError(f"workspace names {', '.join(unknown)}: not uv workspace members")
    seen: set[str] = set()
    todo = list(wanted)
    while todo:
        name = todo.pop()
        if name not in seen:
            seen.add(name)
            todo += edges.get(name, set())
    return sorted(seen)


def package_data(data_file: Path | None) -> dict[str, list[str]]:
    """`{package: [repo paths]}` from the repo's `workspaceData` file (`{"data": {...}}`)."""
    if data_file is None or not data_file.is_file():
        return {}
    return {norm(k): list(v) for k, v in json.loads(data_file.read_text())["data"].items()}


def workspace_paths(root: Path, names: list[str], data_file: Path | None = None) -> list[str]:
    """The paths (relative to root) a job that needs `names` uploads for the workspace."""
    folders = members(root)
    data = package_data(data_file)
    out = ["pyproject.toml", "uv.lock", *(f"{f}/pyproject.toml" for f in folders.values())]
    for name in closure(root, names):
        out += [f"{folders[name]}/{p}" for p in MEMBER_PARTS if (root / folders[name] / p).exists()]
        out += [p for p in data.get(name, []) if (root / p).exists()]
    return list(dict.fromkeys(out))


def upload_root(repo_root: Path, up: dict[str, Any]) -> Path:
    """The folder an upload reads from. A root still holding a `${...}` variable (a `--set` value
    such as a launch-time export of this repo) stands in as the checkout itself: the doctor
    resolves a `workspace` entry there (a hand list is left alone), and at launch the variable is
    substituted and the real check runs."""
    root = str(up.get("root", "."))
    return repo_root if "$" in root else repo_root / root


def expand_upload(
    repo_root: Path, up: dict[str, Any], data_file: Path | None = None
) -> dict[str, Any]:
    """The upload entry with `workspace` replaced by its `paths` (closure first, then the entry's
    own extras); an entry without `workspace` is returned as is."""
    if "workspace" not in up:
        return up
    root = upload_root(repo_root, up)
    entry = {k: v for k, v in up.items() if k != "workspace"}
    paths = workspace_paths(root, list(up["workspace"]), data_file) + list(up.get("paths", []))
    entry["paths"] = list(dict.fromkeys(paths))
    entry.setdefault("exclude", DEFAULT_EXCLUDE)
    return entry


def synced_packages(repo_root: Path, job: dict[str, Any]) -> list[str]:
    """`--package X` names in the job's setup and run scripts: what the host syncs."""
    found: set[str] = set()
    for key in ("setup_script", "run_script"):
        script = repo_root / job.get(key, "")
        if job.get(key) and script.is_file():
            found |= {norm(n) for n in re.findall(r"--package[ =]([\w.-]+)", script.read_text())}
    return sorted(found)


def problems(
    repo_root: Path, job: dict[str, Any], data_file: Path | None = None
) -> tuple[list[str], list[str]]:
    """`(problems, warnings)` for a raw job spec's uploads. A problem: a hand-listed upload of the
    repo root that lacks closure paths of the packages the scripts sync, or a `workspace` entry
    naming a non-member. A warning: an extra absent from this checkout (a runtime input under
    `.local/`); a path with `${...}` is skipped."""
    bad: list[str] = []
    warn: list[str] = []
    synced = synced_packages(repo_root, job)
    for n, up in enumerate(job.get("uploads", [])):
        try:
            full = expand_upload(repo_root, up, data_file)
        except (ValueError, OSError, KeyError) as e:
            bad.append(f"uploads[{n}]: {e}")
            continue
        root = upload_root(repo_root, up)
        if "$" in str(up.get("root", ".")) and "workspace" not in up:
            continue  # a hand list under a variable root: nothing here to check it against
        if "workspace" not in up and synced and (root / "uv.lock").is_file():
            listed = up.get("paths", [])
            try:
                need = workspace_paths(root, synced, data_file)
            except ValueError as e:
                bad.append(f"uploads[{n}]: {e}")
                need = []
            lost = [p for p in need if (root / p).exists() and not _covered(p, listed)]
            if lost:
                bad.append(
                    f"uploads[{n}]: hand list lacks {len(lost)} closure path(s) of "
                    f"{', '.join(synced)}, e.g. {lost[0]} (use `workspace`)"
                )
        for p in full.get("paths", []):
            if "$" not in p and not (root / p).exists() and p not in up.get("optional", []):
                warn.append(f"uploads[{n}]: {p} is absent from this checkout")
    return bad, warn


def _covered(path: str, listed: list[str]) -> bool:
    return any(path == p or path.startswith(p.rstrip("/") + "/") for p in listed)
