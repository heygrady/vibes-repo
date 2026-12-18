"""The trust ladder (job-health policy: smoke, burn-in, full; docs/spec.md, the trust ladder).

- **Where.** `job-trust.json` in the repo's state folder (`scheduler.json` `state`, default
  `.local/scheduler`), beside the `host-<host>-<name>.json` run records: local and gitignored
  like them. Burn-in envelopes are kept beside it under `envelopes/`.
- **The key.** A digest of what the spec runs plus its `code_version` when it declares one (so a
  routine code commit does not reset trust), else plus its setup and run scripts. What the spec
  runs is its JSON in canonical form without the descriptive fields (`DESCRIPTIVE`: `about`,
  `authorization`, `checkpoint`, the reasons, `plan.memory_driver`), so rewording, reformatting
  or reordering keeps the key. Any other spec edit (its modes included) is a new key: trust
  starts over. Owner (tecmo, 2026-12-14), on the raw-bytes digest: "That seems like a mistake.
  That's going to invalidate the ladder constantly."
- **Legacy keys carry over.** A key with no record takes over the record of the same spec's key
  under the old raw-bytes digest (`legacy_key`), so the change of digest re-proves nothing.
- **Script edits inherit.** A key whose spec file is byte-for-byte a proven key's (`spec_digest`
  matches one at `provisional` or `trusted`) differs from it only in its scripts: it starts
  `provisional`, judged against that key's envelope, instead of being refused. Owner (tecmo,
  2026-12-13): "We should not distrust jobs so easily." A finding still demotes it.
- **Levels.** `untrusted` (no green smoke and burn-in for the key), `provisional` (both green),
  `trusted` (a green, judged full run after that). A sustained finding (a yellow or red verdict)
  on any run demotes the key to `untrusted`; a failed exit with no finding neither advances nor
  demotes. A full run of an untrusted key is refused unless `--skip-ladder "<reason>"`.
- **Unjudged** (no telemetry, no host-core): a smoke or burn-in with exit 0 counts as green, with
  a warning (a host without host-core must not block every job); an unjudged full run never
  makes a key `trusted`.
- **Re-judged** (`trust rejudge JOB.json --run R`, rejudge.py): the current job doctor over a
  recorded run's pulled telemetry (step-aware when the run has step marks, or `--steps FILE`
  reconstructs them for an older run). The new verdict is a new entry beside the old one
  (`rejudged: true`, the doctor's version, the `previous` verdict); the old entry is kept, marked
  `rejudged_by`, and the level skips it. The level follows the normal rules: nothing is bypassed.
"""

from __future__ import annotations

import fcntl
import hashlib
import json
import os
import time
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

from . import spec
from .log import die, say
from .values import subst
from .watch import ENVELOPE, telemetry_dir

if TYPE_CHECKING:
    from .host import Ctx

TRUST_FILE = "job-trust.json"
ENVELOPES = "envelopes"  # under the state folder: each green burn-in's envelope
FINDINGS = ("yellow", "red")  # verdicts holding a sustained finding


# Spec fields that describe a job without changing what runs on the host: an edit to them keeps
# the trust key. Top level and in each mode; `plan` keeps its numbers and drops its prose.
DESCRIPTIVE = frozenset(
    {
        "about",
        "authorization",
        "checkpoint",
        "ladder_reason",
        "telemetry_reason",
        "outputs_elsewhere",
    }
)
PLAN_PROSE = frozenset({"memory_driver"})


def _behaviour(job: dict[str, Any]) -> dict[str, Any]:
    """The spec without its descriptive fields: what the trust key covers."""
    out = {k: v for k, v in job.items() if k not in DESCRIPTIVE}
    if isinstance(out.get("plan"), dict):
        out["plan"] = {k: v for k, v in out["plan"].items() if k not in PLAN_PROSE}
    if isinstance(out.get("modes"), dict):
        out["modes"] = {
            m: _behaviour(v) if isinstance(v, dict) else v for m, v in out["modes"].items()
        }
    return out


def _canonical(job_file: Path) -> bytes:
    """The spec file's behaviour as canonical JSON (sorted keys, no whitespace)."""
    raw = json.loads(job_file.read_text())
    return json.dumps(_behaviour(raw), sort_keys=True, separators=(",", ":")).encode()


def _digest(spec_bytes: bytes, repo_root: Path, job: dict[str, Any]) -> str:
    h = hashlib.sha256(spec_bytes)
    version = str(job.get("code_version") or "").strip()
    if version:
        h.update(b"\0code_version\0" + version.encode())
    else:
        for field in ("setup_script", "run_script"):
            path = repo_root / str(job.get(field) or "")
            if job.get(field) and path.is_file():
                h.update(f"\0{field}\0".encode() + path.read_bytes())
    return h.hexdigest()[:16]


def trust_key(repo_root: Path, job_file: Path, job: dict[str, Any]) -> str:
    """The digest trust is kept under: the spec's behaviour (`_canonical`), plus `code_version`
    when the spec declares one, else plus its setup and run scripts' bytes."""
    return _digest(_canonical(job_file), repo_root, job)


def legacy_key(repo_root: Path, job_file: Path, job: dict[str, Any]) -> str:
    """The same spec's key under the old digest of the raw file bytes (scheduler <= 0.13)."""
    return _digest(job_file.read_bytes(), repo_root, job)


def spec_digest(job_file: Path) -> str:
    """The spec's behaviour digest: two keys sharing it differ only in their scripts."""
    return hashlib.sha256(_canonical(job_file)).hexdigest()[:16]


def carry_legacy(state: Path, key: str, legacy: str, digest: str | None = None) -> bool:
    """Give KEY the record LEGACY holds when KEY has none (the digest changed, the spec did not).
    True when a record was carried."""
    if key == legacy:
        return False
    with editing(state) as data:
        keys = data["keys"]
        if key in keys or legacy not in keys:
            return False
        rec = json.loads(json.dumps(keys[legacy]))
        rec["carried_from"] = legacy
        if digest:
            rec["spec_digest"] = digest
        keys[key] = rec
        return True


def key_for(repo_root: Path, job_file: Path, values: dict[str, str]) -> str:
    """`trust_key` for a job file read raw (no host needed): what `trust <job>` prints."""
    job = subst(json.loads(job_file.read_text()), values)
    return trust_key(repo_root, job_file, job)


def legacy_key_for(repo_root: Path, job_file: Path, values: dict[str, str]) -> str:
    """`legacy_key` for a job file read raw: what `trust <job>` carries over."""
    return legacy_key(repo_root, job_file, subst(json.loads(job_file.read_text()), values))


def _path(state: Path) -> Path:
    return state / TRUST_FILE


def load(state: Path) -> dict[str, Any]:
    try:
        data = json.loads(_path(state).read_text())
    except (FileNotFoundError, ValueError):
        data = {}
    data.setdefault("keys", {})
    return data


@contextmanager
def editing(state: Path) -> Generator[dict[str, Any]]:
    """Read, change and atomically write the trust file under a lock (several agents launch)."""
    state.mkdir(parents=True, exist_ok=True)
    with open(state / f"{TRUST_FILE}.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        data = load(state)
        yield data
        tmp = _path(state).with_name(f"{TRUST_FILE}.{os.getpid()}.tmp")
        tmp.write_text(json.dumps(data, indent=2) + "\n")
        tmp.replace(_path(state))


def word(verdict: str | None) -> str:
    """`green`, `yellow` or `red` from a job-doctor verdict line; `unjudged` for None."""
    parts = (verdict or "").split()
    return parts[1] if len(parts) > 1 and parts[0] == "status:" else "unjudged"


@dataclass(frozen=True)
class Standing:
    level: str
    envelope: str | None  # the latest green burn-in's envelope (relative to the state folder)


def standing(runs: list[dict[str, Any]], start: str = "untrusted") -> Standing:
    """The key's level from its runs in launch order (the module docstring's rules); START is
    `provisional` for a key that inherits (script edits of a proven key)."""
    level, smoke, burnin, envelope = start, False, False, None
    for r in runs:
        if r.get("exit") is None or r.get("rejudged_by"):
            continue  # still running, never pulled, or superseded by its re-judged entry
        verdict = r.get("verdict")
        if verdict in FINDINGS:
            level, smoke, burnin, envelope = "untrusted", False, False, None
            continue
        if r["exit"] != 0:
            continue
        if r["mode"] == "smoke":
            smoke = True
        elif r["mode"] == "burnin":
            burnin, envelope = True, r.get("envelope") or envelope
        elif level == "provisional" and verdict == "green":
            level = "trusted"
        if smoke and burnin and level == "untrusted":
            level = "provisional"
    return Standing(level, envelope)


def key_runs(state: Path, key: str) -> list[dict[str, Any]]:
    return list(load(state)["keys"].get(key, {}).get("runs", []))


def level_of(rec: dict[str, Any]) -> Standing:
    """A recorded key's standing, starting provisional when it inherits."""
    return standing(rec.get("runs", []), "provisional" if rec.get("inherits") else "untrusted")


def proven_twin(state: Path, key: str, digest: str) -> tuple[str, Standing] | None:
    """Another key with this spec digest at `provisional` or `trusted`: the key this one's script
    edits came from, the most proven first."""
    found = [
        (k, level_of(rec))
        for k, rec in load(state)["keys"].items()
        if k != key and rec.get("spec_digest") == digest
    ]
    rank = {"trusted": 2, "provisional": 1}
    found = [f for f in found if f[1].level in rank]
    return max(found, key=lambda f: rank[f[1].level]) if found else None


def gate(c: Ctx, skip_reason: str | None) -> None:
    """Before a submit: a full run needs a provisional or trusted key (else refused, unless
    `skip_reason`), and picks up its burn-in envelope as the baseline (`c.baseline`)."""
    if carry_legacy(c.repo.state, c.trust_key, c.legacy_key, spec_digest(c.job_file)):
        say(f"{c.name}: trust key {c.trust_key} carries {c.legacy_key}'s record (new digest)")
    rec = load(c.repo.state)["keys"].get(c.trust_key, {})
    st = level_of(rec)
    if st.level == "untrusted" and not rec.get("runs"):
        twin = proven_twin(c.repo.state, c.trust_key, spec_digest(c.job_file))
        if twin:  # a script edit of a proven key: start provisional, judged against its envelope
            c.inherits, st = twin[0], Standing("provisional", twin[1].envelope)
            say(
                f"{c.name}: trust key {c.trust_key} is new, its scripts edited from {twin[0]} "
                f"({twin[1].level}): it starts provisional, watched and judged"
            )
    if c.mode != "full":
        say(f"{c.name}: {c.mode} run; trust key {c.trust_key} is {st.level}")
        return
    if st.envelope and (c.repo.state / st.envelope).is_file():
        c.baseline = c.repo.state / st.envelope
    if st.level == "untrusted" and spec.ladder_exempt(c.job):
        say(f"{c.name}: outside the trust ladder (declared): {c.job.get('ladder_reason')}")
        return
    if st.level != "untrusted":
        what = f"judged against {st.envelope}" if c.baseline else "no burn-in envelope kept"
        say(f"{c.name}: trust key {c.trust_key} is {st.level}; {what}")
        return
    spec_name = c.job_file.name
    if not skip_reason:
        die(
            f"{c.name}: trust key {c.trust_key} is untrusted (no green smoke and burn-in for this "
            f"spec): run `run {spec_name} --mode smoke`, then `--mode burnin`, or pass "
            '`--skip-ladder "<reason>"` (written into the run and the trust file). Declaring '
            "`code_version` in the spec keeps trust across routine script edits"
        )
    say(f"{c.name}: warning: untrusted, the ladder skipped: {skip_reason}")


def submitted(c: Ctx, skip_reason: str | None) -> None:
    """After a submit: the run's entry (no exit yet), keyed by run name and Slurm job."""
    entry = {
        "run": c.name,
        "slurm_job": c.sess.get("slurm_job"),
        "host": c.host,
        "mode": c.mode,
        "submitted": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "exit": None,
        "verdict": None,
    }
    if skip_reason:
        entry["skip_ladder"] = skip_reason
        c.sess["skip_ladder"] = skip_reason  # the run record says so too
    with editing(c.repo.state) as data:
        rec = data["keys"].setdefault(c.trust_key, {"spec": _rel(c), "runs": []})
        rec["code_version"] = c.job.get("code_version")
        rec["spec_digest"] = spec_digest(c.job_file)
        if c.inherits:
            rec.setdefault("inherits", c.inherits)
        rec["runs"] = [r for r in rec["runs"] if not _same(r, entry)] + [entry]


def finished(c: Ctx, code: int, verdict: str | None) -> None:
    """After a pull of a finished run: its exit and verdict, a burn-in's envelope kept locally,
    and the key's level said. Never changes the exit code."""
    v = word(verdict)
    envelope = _keep_envelope(c) if c.mode == "burnin" and v == "green" else None
    with editing(c.repo.state) as data:
        rec = data["keys"].setdefault(c.trust_key, {"spec": _rel(c), "runs": []})
        probe = {"run": c.name, "slurm_job": c.sess.get("slurm_job")}
        entry = next((r for r in rec["runs"] if _same(r, probe)), None)
        if entry is None:  # launched before trust was kept: record it now
            entry = {**probe, "host": c.host, "mode": c.mode, "submitted": None}
            rec["runs"].append(entry)
        entry.update(finished=time.strftime("%Y-%m-%dT%H:%M:%S%z"), exit=code, verdict=v)
        entry["report"] = verdict
        if envelope:
            entry["envelope"] = envelope
        level = level_of(rec).level
    if v == "unjudged" and code == 0:
        if c.mode == "full":
            say(f"trust: warning: an unjudged full run does not make {c.trust_key} trusted")
        else:
            say(f"trust: warning: {c.mode} counted green unjudged (exit 0, no job-doctor verdict)")
    if spec.ladder_exempt(c.job):  # its level never gates it: say what it is instead
        say(f"trust: {c.mode} {v}, exit {code}; outside the trust ladder (declared)")
        return
    say(f"trust: {c.mode} {v}, exit {code}; key {c.trust_key} is {level}")


def _keep_envelope(c: Ctx) -> str | None:
    """Copy the burn-in's envelope from the host into `<state>/envelopes/`; its relative path."""
    rc, out = c.sh(f"cat {telemetry_dir(c.job, c.remote)}/{ENVELOPE} 2>/dev/null", 30)
    try:
        envelope = json.loads(out) if rc == 0 else None
    except ValueError:
        envelope = None
    if not isinstance(envelope, dict):
        say("trust: warning: the burn-in left no envelope; a full run is judged without one")
        return None
    rel = f"{ENVELOPES}/{c.trust_key}-{c.sess.get('slurm_job') or 'run'}.json"
    dest = c.repo.state / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(envelope, indent=2) + "\n")
    return rel


def _same(a: dict[str, Any], b: dict[str, Any]) -> bool:
    return a.get("run") == b.get("run") and a.get("slurm_job") == b.get("slurm_job")


def _rel(c: Ctx) -> str:
    try:
        return str(c.job_file.resolve().relative_to(c.repo.root.resolve()))
    except ValueError:
        return str(c.job_file)


def run_levels(state: Path) -> dict[str, str]:
    """Each run name's key level, from its latest entry: `status` shows it for running jobs."""
    found: dict[str, str] = {}
    for rec in load(state)["keys"].values():
        level = level_of(rec).level
        for r in rec.get("runs", []):
            found[r["run"]] = level
    return found


def describe(state: Path, key: str, spec_name: str) -> str:
    """What `trust <job>` prints: the key, its level, its baseline envelope and its runs."""
    rec = load(state)["keys"].get(key, {})
    runs = list(rec.get("runs", []))
    st = level_of(rec)
    inherits = f" (inherits from {rec['inherits']})" if rec.get("inherits") else ""
    lines = [
        f"{spec_name}: trust key {key}: {st.level}{inherits}",
        f"baseline envelope: {state / st.envelope if st.envelope else 'none'}",
    ]
    if not runs:
        lines.append("no runs recorded for this key (an edited spec or scripts start over)")
    for r in runs:
        skip = f"  skip-ladder: {r['skip_ladder']}" if r.get("skip_ladder") else ""
        exit_code = "running/unpulled" if r.get("exit") is None else f"exit {r['exit']}"
        when = r.get("finished") or r.get("submitted") or "?"
        note = ""
        if r.get("rejudged"):
            was = r["previous"]["verdict"]
            note = f"  rejudged {r.get('rejudged_at')} ({r.get('doctor')}), was {was}"
        elif r.get("rejudged_by"):
            note = "  superseded by its re-judge"
        lines.append(
            f"  {r['mode']:<6} {r['run']} slurm {r.get('slurm_job')} {when} {exit_code} "
            f"{r.get('verdict') or '-'}{skip}{note}"
        )
    return "\n".join(lines)
