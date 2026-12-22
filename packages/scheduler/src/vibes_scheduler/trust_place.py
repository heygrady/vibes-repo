"""Where a key is proven: the kind of host and its accelerator (docs/spec.md, the trust ladder).

The ladder proves a spec once. A new kind of machine has its own ways to fail (its tools, its
accelerator, its Drive login), so the first full run there waits for one clean run there, a smoke
is enough. The burn-in is never repeated. Two Colab GPUs are one place; Colab and a Slurm GPU host
are two.

A run records its place when it is submitted. An older record names only its host, which the hosts
file still explains; one that names no known host ran on the repo's default host.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from . import matching

if TYPE_CHECKING:
    from .repo import Host, Repo

ANY = "?"  # an accelerator the hosts file does not state: it is never held against a run


def of_host(conf: Host) -> str:
    """`slurm/cuda`, `colab/cuda`, `local/mps`, or `slurm/?` when nobody said."""
    return f"{conf.kind}/{matching.facts(conf).accelerator or ANY}"


def of_run(repo: Repo, run: dict[str, Any]) -> str:
    if run.get("place"):
        return str(run["place"])
    hosts = repo.hosts()
    name = run.get("host")
    known = name if name in hosts["hosts"] else hosts["default"]
    return of_host(repo.host(str(known)))


def same(a: str, b: str) -> bool:
    (kind_a, _, acc_a), (kind_b, _, acc_b) = a.partition("/"), b.partition("/")
    return kind_a == kind_b and (acc_a == acc_b or ANY in (acc_a, acc_b))


def clean(run: dict[str, Any]) -> bool:
    """It finished there, and the job doctor saw no danger. A skipped ladder is still a run."""
    return run.get("exit") == 0 and not run.get("rejudged_by") and run.get("verdict") != "red"


def runs_behind(keys: dict[str, Any], key: str) -> list[dict[str, Any]]:
    """The key's runs, and those of the keys it inherits from (its scripts before an edit)."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    at: str | None = key
    while at and at not in seen:
        seen.add(at)
        rec = keys.get(at) or {}
        out += rec.get("runs", [])
        at = rec.get("inherits")
    return out


def proven_places(repo: Repo, runs: list[dict[str, Any]]) -> list[str]:
    return sorted({of_run(repo, r) for r in runs if clean(r)})


def proven(repo: Repo, runs: list[dict[str, Any]], conf: Host) -> bool:
    """Whether a clean run of the spec is on record for this host's place."""
    here = of_host(conf)
    return any(same(p, here) for p in proven_places(repo, runs))
