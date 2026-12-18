"""Private packages onto a host as locked wheels
(ticket 261218-standards-scheduler-private-packages).

Hosts have no GitHub credential, by design. A job names the private packages it needs,
`"environment": {"recipe": ..., "packages": ["vibes-store"]}`, by their names in the submitting
repo's `uv.lock`, where each is a git source pinned to a commit. At `run` the launcher builds a
wheel for exactly that commit on the Mac (which has the credential: `git fetch` of the one commit,
then `uv build --wheel` of its subdirectory), cached by name and commit under the repo's state
folder, and uploads the job's set to `<run>/wheels/` with `requirements-private.txt` pinning
each version. Setup gets `UV_FIND_LINKS` and `UV_CONSTRAINT` pointing there, so a plain
`uv pip install vibes-store` installs the shipped wheel. Private packages the named ones depend on
(in the lock) come too. The wheels join the recipe's key (`envs.recipe_digest`), and the pin file
the driver's `SETUP_KEY` for a job with no recipe, so a version or commit bump sets up again
(docs/scheduler.md#private-packages).
"""

from __future__ import annotations

import shutil
import tomllib
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlsplit

from . import processes
from .log import die, say

FOLDER = "wheels"  # under the run folder on the host
# a `requirements*.txt` name, so the driver's SETUP_KEY covers it: a job with no recipe sets up
# again when a pin moves
CONSTRAINTS = "requirements-private.txt"


@dataclass(frozen=True)
class Locked:
    """One private package as the lock pins it."""

    name: str
    version: str
    url: str  # the git remote, without query or fragment
    subdirectory: str
    commit: str

    @property
    def pin(self) -> str:
        """What joins the recipe key beside the wheel's file name: the version and the commit."""
        return f"{self.name}=={self.version}@{self.commit}"


@dataclass(frozen=True)
class Staged:
    """The job's wheels, staged on the Mac for upload."""

    folder: Path
    files: list[str]  # wheel file names, then constraints.txt
    pins: list[str]

    @property
    def key(self) -> list[str]:
        return sorted([*self.pins, *(f for f in self.files if f.endswith(".whl"))])

    def upload(self, remote: str) -> dict[str, Any]:
        return {"root": str(self.folder), "paths": self.files, "dest": f"{remote}/{FOLDER}"}

    def env(self, remote: str) -> dict[str, str]:
        where = f"{remote}/{FOLDER}"
        return {"UV_FIND_LINKS": where, "UV_CONSTRAINT": f"{where}/{CONSTRAINTS}"}


def declared(job: dict[str, Any]) -> list[str]:
    return list((job.get("environment") or {}).get("packages") or [])


def parse_git(source: str) -> tuple[str, str, str]:
    """(remote, subdirectory, commit) of a lock's git source
    (`https://github.com/o/r.git?subdirectory=packages%2Fstore&tag=...#<sha>`)."""
    parts = urlsplit(source)
    sub = parse_qs(parts.query).get("subdirectory", [""])[0]
    return f"{parts.scheme}://{parts.netloc}{parts.path}", sub, parts.fragment


def locked(repo_root: Path, names: list[str]) -> list[Locked]:
    """The named packages and every private package they depend on, as `uv.lock` pins them.
    ValueError names a package that is missing or not a git source (not private)."""
    lock = repo_root / "uv.lock"
    if not lock.is_file():
        raise ValueError(f"environment.packages needs the repo's uv.lock ({lock} not found)")
    table = {p["name"]: p for p in tomllib.loads(lock.read_text()).get("package", [])}
    out: dict[str, Locked] = {}
    todo = list(names)
    while todo:
        name = todo.pop(0)
        if name in out:
            continue
        pkg = table.get(name)
        if pkg is None:
            raise ValueError(f"environment.packages: {name!r} is not in uv.lock")
        git = (pkg.get("source") or {}).get("git")
        if not git:
            raise ValueError(
                f"environment.packages: {name!r} is not a private package (no git source in "
                "uv.lock); a registry package installs on the host as it is"
            )
        url, sub, commit = parse_git(git)
        if not commit:
            raise ValueError(f"environment.packages: {name!r} has no locked commit in uv.lock")
        out[name] = Locked(name, pkg["version"], url, sub, commit)
        for dep in pkg.get("dependencies") or []:
            if (table.get(dep["name"], {}).get("source") or {}).get("git"):
                todo.append(dep["name"])
    return sorted(out.values(), key=lambda p: p.name)


def problem(job: dict[str, Any], repo_root: Path) -> str | None:
    """Why a job's `environment.packages` cannot run, or None."""
    conf = job.get("environment") or {}
    if "packages" not in conf:
        return None
    names = conf["packages"]
    if not isinstance(names, list) or not all(isinstance(n, str) and n for n in names):
        return "environment.packages: a list of package names from the repo's uv.lock"
    try:
        locked(repo_root, names)
    except ValueError as e:
        return str(e)
    return None


def check(argv: list[str], what: str) -> None:
    r = processes.runner.run(argv, capture_output=True, text=True)
    if r.returncode != 0:
        tail = "\n".join((r.stderr or r.stdout or "").strip().splitlines()[-10:])
        die(f"building the {what} wheel failed ({' '.join(argv[:3])}): {tail}")


def build(pkg: Locked, cache: Path) -> Path:
    """The package's wheel for its locked commit, built once on the Mac: `git fetch` of that one
    commit (the Mac's credential), `uv build --wheel` of its subdirectory. Cached at
    `<cache>/<name>-<commit 12>/`; a half build never lands there."""
    home = cache / f"{pkg.name}-{pkg.commit[:12]}"
    found = sorted(home.glob("*.whl")) if home.is_dir() else []
    if len(found) == 1:
        return found[0]
    tmp = cache / f".tmp-{home.name}"
    shutil.rmtree(tmp, ignore_errors=True)
    src, out = tmp / "src", tmp / "out"
    src.mkdir(parents=True)
    say(f"building the {pkg.name} {pkg.version} wheel at {pkg.commit[:12]} (once, on this Mac)")
    check(["git", "-C", str(src), "init", "-q"], pkg.name)
    check(["git", "-C", str(src), "fetch", "-q", "--depth", "1", pkg.url, pkg.commit], pkg.name)
    check(["git", "-C", str(src), "-c", "advice.detachedHead=false", "checkout", "-q",
           "FETCH_HEAD"], pkg.name)  # fmt: skip
    project = src / pkg.subdirectory if pkg.subdirectory else src
    check(["uv", "build", "--wheel", "--out-dir", str(out), str(project)], pkg.name)
    wheels = sorted(out.glob("*.whl")) if out.is_dir() else []
    if len(wheels) != 1:
        die(f"building the {pkg.name} wheel made {len(wheels)} wheels, not one: {out}")
    shutil.rmtree(home, ignore_errors=True)
    home.mkdir(parents=True)
    wheel = wheels[0].rename(home / wheels[0].name)
    shutil.rmtree(tmp, ignore_errors=True)
    return wheel


def stage(repo_root: Path, state: Path, job_name: str, names: list[str]) -> Staged | None:
    """Build (or reuse) the job's wheels and gather them, with the pin file, in
    `<state>/wheels/jobs/<job>/` for the upload. None when the job names no packages."""
    if not names:
        return None
    try:
        pkgs = locked(repo_root, names)
    except ValueError as e:
        die(f"{job_name}: {e}")
    cache = state / FOLDER
    folder = cache / "jobs" / job_name
    shutil.rmtree(folder, ignore_errors=True)
    folder.mkdir(parents=True)
    files = []
    for pkg in pkgs:
        wheel = build(pkg, cache)
        shutil.copy2(wheel, folder / wheel.name)
        files.append(wheel.name)
    pins = "".join(f"# {p.name} at {p.commit}\n{p.name}=={p.version}\n" for p in pkgs)
    (folder / CONSTRAINTS).write_text(pins)
    say(f"{job_name}: private packages as wheels: {', '.join(files)}")
    return Staged(folder, [*files, CONSTRAINTS], [p.pin for p in pkgs])
