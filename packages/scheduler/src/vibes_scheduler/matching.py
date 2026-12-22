"""Does this job fit this host: what the job needs, what the host has, and every gap between them.

`match` is pure and reads the job and the host entry alone (hosts.json), so `run` asks it before
anything is sent and `where` asks it of every host without a connection (docs/spec.md, "Where a
job fits").

A **gap** refuses the run. A fact nobody declared is **unknown** and never refuses. A **note** is
a mismatch that does not stop a run: with no Slurm nothing enforces `host.mem_gb`, so there only
the planned peak (`plan.memory_gib`) is held against the machine's memory.
"""

from __future__ import annotations

import json
import re
from collections.abc import Collection
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypeGuard

from . import drive_spec, job_lib, queue_spec, spec
from .driver import DEFAULT_REQUEST
from .log import die, say
from .repo import HOST_KINDS, Host, Repo
from .values import numbers, subst

if TYPE_CHECKING:
    from .host import Ctx

GPU_NEEDS = ("none", "any", "cuda")
ACCELERATORS = ("cuda", "mps", "none")
ENDPOINT = re.compile(r"[a-z0-9][a-z0-9._-]*")
SCRATCH = "scratch"  # in the run folder: gone with the run, never pulled


def _number(v: Any) -> TypeGuard[float]:
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _unset(v: Any) -> bool:
    """A `${KEY}` nobody gave a value yet (`where` and `doctor` read specs without `--set`)."""
    return isinstance(v, str) and "${" in v


@dataclass(frozen=True)
class Facts:
    """What a host has; None is unknown."""

    accelerator: str | None = None
    gpu_gib: float | None = None
    ram_gib: float | None = None
    cpus: float | None = None
    containers: bool | None = None
    endpoints: dict[str, str] | None = None
    spends: bool | None = None


def facts(conf: Host) -> Facts:
    """The host entry's facts, with the defaults its kind or its other fields settle: a Slurm host
    runs containers and a detached one has no podman; a Colab entry's `gpu` or `tpu` says what the
    VM has, and it spends Compute Units; a Slurm or ssh entry with `gpu_gib` has a CUDA card; a
    `local` host is a Mac (`mps`, never CUDA).
    ValueError names a fact with a bad value."""
    raw = conf.raw
    for key in ("gpu_gib", "ram_gib", "cpus"):
        if raw.get(key) is not None and (not _number(raw[key]) or raw[key] < 0):
            raise ValueError(f"host {conf.name}: `{key}` must be a number, got {raw[key]!r}")
    for key in ("containers", "spends"):
        if raw.get(key) is not None and not isinstance(raw[key], bool):
            raise ValueError(f"host {conf.name}: `{key}` must be true or false, got {raw[key]!r}")
    ends = raw.get("endpoints")
    if ends is not None and not (
        isinstance(ends, dict) and all(isinstance(u, str) and u for u in ends.values())
    ):
        raise ValueError(f"host {conf.name}: `endpoints` maps a server's name to its URL")
    gpu_gib, accelerator = raw.get("gpu_gib"), raw.get("accelerator")
    if accelerator is not None and accelerator not in ACCELERATORS:
        raise ValueError(
            f"host {conf.name}: `accelerator` is one of {', '.join(ACCELERATORS)}, "
            f"got {accelerator!r}"
        )
    if accelerator is None:
        if conf.is_local:
            accelerator = "mps"
        elif conf.is_colab:
            accelerator = "cuda" if conf.colab_gpu else None if conf.colab_tpu else "none"
        elif gpu_gib is not None:
            accelerator = "cuda" if gpu_gib else "none"
    containers, spends = raw.get("containers"), raw.get("spends")
    return Facts(
        accelerator=accelerator,
        gpu_gib=gpu_gib,
        ram_gib=raw.get("ram_gib"),
        cpus=raw.get("cpus"),
        containers=not conf.is_detached if containers is None else containers,
        endpoints=ends,
        spends=True if spends is None and conf.is_colab else spends,
    )


def gpu_need(job: dict[str, Any]) -> str:
    """`host.gpu`, else what the request always meant: CUDA for a job that asks for a GPU."""
    want = job.get("host") or {}
    gpus = want.get("gpus", DEFAULT_REQUEST["gpus"])
    return str(want.get("gpu") or ("cuda" if _unset(gpus) or gpus else "none"))


def problem(job: dict[str, Any], hosts: Collection[str]) -> str | None:
    """Why the job's `host.gpu`, `host.gpu_gib`, `host.endpoint` or `not_on` is malformed, or
    None. HOSTS are the repo's host names: a `not_on` typo would otherwise exclude nothing."""
    want = job.get("host") or {}
    gpu, gib, end, gpus = (want.get(k) for k in ("gpu", "gpu_gib", "endpoint", "gpus"))
    if gpu is not None and not _unset(gpu) and gpu not in GPU_NEEDS:
        return f"host.gpu is one of {', '.join(GPU_NEEDS)}, got {gpu!r}"
    if gpu == "none" and _number(gpus) and gpus:
        return f"host.gpu is none but host.gpus is {gpus}"
    if gpu in ("any", "cuda") and _number(gpus) and not gpus:
        return f"host.gpu is {gpu} but host.gpus is 0"
    if gib is not None and not _unset(gib):
        if not _number(gib) or gib <= 0:
            return f"host.gpu_gib must be a number over 0, got {gib!r}"
        if gpu_need(job) == "none":
            return "host.gpu_gib is set but the job asks for no GPU"
    if end is not None and not _unset(end):
        if not isinstance(end, str) or not ENDPOINT.fullmatch(end):
            return f"host.endpoint is a server's name from hosts.json `endpoints`, got {end!r}"
    never = job.get("not_on")
    if never is None:
        return None
    reasons = never.values() if isinstance(never, dict) else [None]
    if not all(isinstance(w, str) and w.strip() for w in reasons):
        return "not_on maps a host or a kind to the reason the job must not run there"
    strange = sorted(set(never) - set(hosts) - set(HOST_KINDS))
    if strange:
        return (
            f"not_on names {', '.join(strange)}: neither a host in the hosts file nor a kind "
            f"({', '.join(HOST_KINDS)})"
        )
    return None


@dataclass
class Match:
    host: str
    kind: str
    facts: Facts
    gaps: list[str] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    @property
    def fits(self) -> bool:
        return not self.gaps

    def _at_most(self, what: str, need: Any, has: float | None, fact: str, unit: str) -> None:
        """One amount against the host's: a gap, an unknown, or nothing to say."""
        if need is None:
            return
        if _unset(need):
            self.unknown.append(f"{what} ({need} is not set)")
        elif has is None:
            self.unknown.append(fact)
        elif _number(need) and need > has:
            self.gaps.append(f"{what} is {need:g}{unit}, the host has {has:g}{unit} ({fact})")


def match(job: dict[str, Any], conf: Host) -> Match:
    """Every gap between the job (its mode merged in) and the host, from the files alone."""
    have = facts(conf)
    m = Match(conf.name, conf.kind, have)
    want, plan, never = job.get("host") or {}, job.get("plan") or {}, job.get("not_on") or {}
    for key in dict.fromkeys((conf.name, conf.kind)):
        if key in never:
            m.gaps.append(f"not_on {key}: {never[key]}")
    gpu = gpu_need(job)
    if gpu != "none":
        if have.accelerator is None:
            m.unknown.append("accelerator")
        elif have.accelerator == "none" or (gpu == "cuda" and have.accelerator != "cuda"):
            kind = "CUDA" if gpu == "cuda" else "a GPU"
            m.gaps.append(f"the job needs {kind}, the host's accelerator is {have.accelerator}")
        if have.accelerator != "none":
            m._at_most("host.gpu_gib", want.get("gpu_gib"), have.gpu_gib, "gpu_gib", " GiB")
    if conf.is_detached:  # nothing enforces the request: the planned peak is what must fit
        m._at_most("plan.memory_gib", plan.get("memory_gib"), have.ram_gib, "ram_gib", " GiB")
        asked = want.get("mem_gb")
        if _number(asked) and have.ram_gib is not None and asked > have.ram_gib:
            m.notes.append(
                f"host.mem_gb asks {asked:g}, the host has {have.ram_gib:g} (not enforced)"
            )
    else:
        m._at_most("host.mem_gb", want.get("mem_gb"), have.ram_gib, "ram_gib", " GiB")
        m._at_most("host.cpus", want.get("cpus"), have.cpus, "cpus", "")
    if want.get("container") and have.containers is False:
        m.gaps.append(
            "the job runs in a container (host.container) and the host runs none; use an "
            "environment recipe with `container: false`"
        )
    end = want.get("endpoint")
    if end:
        if have.endpoints is None:
            m.unknown.append(f"endpoints ({end})")
        elif end not in have.endpoints:
            names = ", ".join(have.endpoints) or "none"
            m.gaps.append(f"no endpoint {end!r} (the host has {names})")
    for gap in (
        drive_spec.login_problem(conf) if job.get("drive") else None,
        queue_spec.mount_problem(job, conf),
    ):
        if gap:
            m.gaps.append(gap)
    return m


def gate(c: Ctx, *, tell: bool = False) -> Match:
    """Refuse a job that does not fit its host, naming every gap; TELL says what is unknown."""
    try:
        bad = problem(c.job, c.repo.hosts()["hosts"])
        m = match(c.job, c.conf)
    except ValueError as e:
        die(str(e))
    if bad:
        die(f"{c.name}: {bad}")
    if m.gaps:
        die(
            f"{c.name} does not fit {c.host}: {'; '.join(m.gaps)} "
            f"(`vibes-scheduler where {c.job_file}` lists the hosts it fits)"
        )
    end = (c.job.get("host") or {}).get("endpoint")
    if tell and end and m.facts.endpoints is None:
        say(f"{c.name}: warning: {c.host} declares no endpoints: $JOB_ENDPOINT is not set")
    return m


def job_env(job: dict[str, Any], conf: Host, remote: str, req: dict[str, Any]) -> dict[str, str]:
    """What a job may read about where it runs, the same names on every host; a value nobody knows
    is left out. The job's own `env` wins over these."""
    have = facts(conf)
    want = job.get("host") or {}
    env = {
        "JOB_DIR": remote,
        "SCRATCH": f"{remote}/{SCRATCH}",
        "JOB_LIB": f"{remote}/{job_lib.FILE}",
    }
    if job.get("outputs_dir"):
        env["JOB_OUT_DIR"] = str(job["outputs_dir"])
    if gpu_need(job) == "none" or have.accelerator == "none":
        env["JOB_DEVICE"] = "cpu"
    else:
        if have.accelerator:
            env["JOB_DEVICE"] = have.accelerator
        if have.gpu_gib:
            env["JOB_GPU_GIB"] = f"{have.gpu_gib:g}"
    # with no Slurm a request can be past the machine: never promise more than it has
    for name, asked, has in (
        ("JOB_CPUS", req.get("cpus"), have.cpus),
        ("JOB_MEM_GB", req.get("mem_gb"), have.ram_gib),
    ):
        if asked is not None:
            env[name] = f"{min(asked, has) if has else asked:g}"
    url = (have.endpoints or {}).get(str(want.get("endpoint")))
    if url:
        env["JOB_ENDPOINT"] = url
    return env


def where(
    repo: Repo, job_file: Path, values: dict[str, str], mode: str = "full", as_json: bool = False
) -> int:
    """Print every host of the repo as `fits` or `no` with its gaps. No connection is made; free
    disk is read when a run starts. Exit 1 when the job fits no host."""
    names = repo.hosts()["hosts"]
    try:
        job = numbers(spec.apply_mode(subst(json.loads(job_file.read_text()), values), mode))
        bad = problem(job, names)
        rows = [match(job, repo.host(name)) for name in names]
    except ValueError as e:
        die(f"{job_file.name}: {e}")
    if bad:
        die(f"{job_file.name}: {bad}")
    if as_json:
        hosts = [
            {
                "host": m.host, "kind": m.kind, "fits": m.fits, "gaps": m.gaps,
                "unknown": m.unknown, "notes": m.notes, "facts": vars(m.facts),
            }
            for m in rows
        ]  # fmt: skip
        print(json.dumps({"job": job["name"], "mode": mode, "hosts": hosts}, indent=2))
    else:
        width = max(len(m.host) for m in rows)
        for m in rows:
            print(f"{m.host:<{width}}  {'fits' if m.fits else 'no: ' + '; '.join(m.gaps)}")
            extra = [f"unknown: {', '.join(m.unknown)}"] if m.unknown else []
            extra += m.notes + (["spends money or Compute Units"] if m.facts.spends else [])
            for line in extra:
                print(f"{'':<{width}}  - {line}")
    return 0 if any(m.fits for m in rows) else 1
