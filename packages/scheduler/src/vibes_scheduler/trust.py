"""The trust ladder (job-health policy: smoke, burn-in, full; docs/spec.md, the trust ladder).

- **Where.** `job-trust.json` in the repo's state folder (`scheduler.json` `state`, default
  `.local/scheduler`), beside the `host-<host>-<name>.json` run records: local and gitignored
  like them. Burn-in envelopes are kept beside it under `envelopes/`.
- **The key** (owner, tecmo, 2026-12-17: "a check that crudely checks for file modification is
  not ideal"). A digest of what shapes the job's resources (`shaping`): `name`, `host` (the
  request), `assets`, `steps`, `serve`, `ladder`, `telemetry`, `plan`'s numbers, the `env` entries
  whose names say size, model, workers, batch, sources, memory or GPU (`SHAPING_ENV`, plus any
  name in the spec's `trust_env`), the same projection of each mode, and `code_version` when
  declared. Scripts, paths, prose, ordinary env values and `max_hours` do not enter it: editing
  them keeps the key and its baselines. `code_version` is the manual "I changed resource behaviour"
  switch.
- **Older keys carry over.** A key with no record takes over the record of the same spec's key
  under the digest of scheduler 0.14-0.17 (the whole spec plus `code_version` or scripts,
  `behaviour_key`), else under the raw-bytes digest of 0.13 and earlier (`legacy_key`), so the
  change of digest re-proves nothing. A spec that matches a recorded key's `spec_digest` (the
  whole spec, scripts aside) starts `provisional` from it (`inherits`), judged against its
  envelope. Owner (tecmo, 2026-12-13): "We should not distrust jobs so easily."
- **Levels.** `untrusted` (no green smoke and burn-in for the key), `provisional` (both), `trusted`
  (a judged full run after that). A verdict is **red** (a danger) or **yellow** (drift): the doctor
  decides (host-core `job_doctor`: red is `vram_spillover`, `swap_thrash`, `rate_regression`,
  `crash_under_load`, creep of 8 GiB or more; yellow is `gpu_starved`, `disk_hammering`,
  `envelope_breach`, moderate creep). Yellow is a warning on the run record (`warnings`) and the
  run counts as clean: it never demotes. Red is an **open danger**: that run does not count, a
  trusted key drops to `provisional`, and the next full run is refused until a run clears it, a
  burn-in (or, for a smoke's danger, a smoke) with no red finding; `--skip-ladder` still runs and
  never clears it. A failed exit with no finding neither advances nor demotes. A full run of an
  untrusted key is refused unless `--skip-ladder "<reason>"`.
- **Places.** The first full run on a new kind of host or accelerator needs one clean run there
  (a smoke), never a second burn-in (trust_place.py).
- **Overrides** are counted per key: `trust` shows how many full runs skipped the ladder, and a
  second `--skip-ladder` in a row prints that the rule or the spec is wrong (ticket it).
- **Resumed runs.** A full run that resumes after recorded steps (its burn-in's, in the same run
  folder) is judged on the steps it runs: the doctor judges each marked step against that step's
  own envelope, and the run records `steps_ran` from the report.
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
import json
import os
import re
import time
from collections.abc import Generator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

from . import spec, speed, trust_place
from .log import die, say
from .trustkey import (  # noqa: F401  (the key functions are trust's public face)
    behaviour_key,
    key_for,
    legacy_key,
    prior_keys,
    prior_keys_for,
    shaping,
    spec_digest,
    trust_key,
)
from .watch import ENVELOPE, telemetry_dir

if TYPE_CHECKING:
    from .host import Ctx

TRUST_FILE = "job-trust.json"
ENVELOPES = "envelopes"  # under the state folder: each green burn-in's envelope
DANGERS = ("red",)  # verdicts holding a hard danger; a yellow verdict is drift: a warning only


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


def carry_priors(state: Path, key: str, priors: list[str], digest: str | None = None) -> str | None:
    """Carry the first of PRIORS (the key's older digests, newest first) that holds a record to
    KEY (`carry_legacy`); the prior carried, None when nothing was."""
    for prior in priors:
        if carry_legacy(state, key, prior, digest):
            return prior
    return None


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
    danger: str | None = None  # an open hard danger: what, from which run (blocks a full run)


RANK = {"smoke": 0, "burnin": 1, "full": 2}


def finding_lines(report: str | None, severity: str) -> list[str]:
    """The doctor's findings of one severity from a verdict report: `memory_creep (step train)`."""
    found = []
    for line in (report or "").splitlines():
        tag = f"[{severity}] "
        if line.startswith(tag):
            found.append(line[len(tag) :].split(":", 1)[0].strip())
    return found


def steps_ran(report: str | None) -> list[str]:
    """The steps a step-aware report says the run ran: `steps=2 (prepare, train)`."""
    m = re.search(r"steps=\d+ \(([^)]*)\)", (report or "").split("\n", 1)[0])
    return [n.strip() for n in m.group(1).split(",") if n.strip()] if m else []


def standing(runs: list[dict[str, Any]], start: str = "untrusted") -> Standing:
    """The key's level from its runs in launch order (the module docstring's rules); START is
    `provisional` for a key that inherits (a proven twin's spec)."""
    level, smoke, burnin, envelope = start, False, False, None
    danger: str | None = None
    clears = 0  # the lowest mode rank whose clean run clears the open danger
    for r in runs:
        if r.get("exit") is None or r.get("rejudged_by"):
            continue  # still running, never pulled, or superseded by its re-judged entry
        verdict, mode = r.get("verdict"), str(r.get("mode"))
        if verdict in DANGERS:
            codes = ", ".join(finding_lines(r.get("report"), "red")) or "red verdict"
            danger = f"{r.get('run')} ({mode}): {codes}"
            clears = min(RANK.get(mode, 2), 1)  # a full run's danger is cleared by a burn-in
            if mode == "smoke":
                smoke = False
            elif mode == "burnin":
                burnin = False
            elif level == "trusted":
                level = "provisional"
            continue
        if r["exit"] != 0 or r.get("skip_ladder"):
            continue  # a failed exit with no finding, or a skipped ladder: nothing proven
        if danger and RANK.get(mode, 2) >= clears:
            danger = None
        if mode == "smoke":
            smoke = True
        elif mode == "burnin":
            burnin, envelope = True, r.get("envelope") or envelope
        elif level == "provisional" and verdict in ("green", "yellow"):
            level = "trusted"
        if smoke and burnin and level == "untrusted":
            level = "provisional"
    return Standing(level, envelope, danger)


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
    carried = carry_priors(c.repo.state, c.trust_key, c.prior_keys, spec_digest(c.job_file))
    if carried:
        say(f"{c.name}: trust key {c.trust_key} carries {carried}'s record (new digest)")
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
    _say_speed(c, rec)
    if st.envelope and (c.repo.state / st.envelope).is_file():
        c.baseline = c.repo.state / st.envelope
    if st.level == "untrusted" and spec.ladder_exempt(c.job):
        say(f"{c.name}: outside the trust ladder (declared): {c.job.get('ladder_reason')}")
        return
    if st.danger:
        if not skip_reason:
            die(
                f"{c.name}: trust key {c.trust_key} has an open danger: {st.danger}. A full run "
                f"waits until a run clears it: `run {c.job_file.name} --mode burnin` (a burn-in "
                "with no red finding clears it), or pass "
                '`--skip-ladder "<reason>"` (recorded in the run and the trust file)'
            )
        say(f"{c.name}: warning: open danger ({st.danger}), the ladder skipped: {skip_reason}")
        _say_overrides(rec, skip_reason)
        return
    if st.level != "untrusted":
        needs = place_needed(c, c.inherits)
        if needs and not skip_reason:
            die(
                f"{c.name}: trust key {c.trust_key} is {st.level}, but nothing of it has run on "
                f"{needs}: one smoke there first, `run {c.job_file.name} --host {c.host} --mode "
                'smoke` (no second burn-in), or pass `--skip-ladder "<reason>"`'
            )
        if needs:
            say(f"{c.name}: warning: never ran on {needs}, the smoke skipped: {skip_reason}")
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
    _say_overrides(rec, skip_reason)


def _say_speed(c: Ctx, rec: dict[str, Any]) -> None:
    """Before a full run: what the key's runs (or its proven twin's) say about the job's speed."""
    if spec.ladder_exempt(c.job):
        return
    twin = load(c.repo.state)["keys"].get(c.inherits, {}) if c.inherits else {}
    runs = [*twin.get("runs", []), *rec.get("runs", [])]
    if said := speed.notice(runs):
        say(f"{c.name}: {said}")


def place_needed(c: Ctx, twin: str | None = None) -> str | None:
    """The place (`local/mps`) a full run of a proven key still needs a smoke on, or None."""
    if spec.ladder_exempt(c.job):
        return None
    keys = load(c.repo.state)["keys"]
    runs = trust_place.runs_behind(keys, c.trust_key)
    runs += trust_place.runs_behind(keys, twin) if twin else []
    return None if trust_place.proven(c.repo, runs, c.conf) else trust_place.of_host(c.conf)


def submitted(c: Ctx, skip_reason: str | None) -> None:
    """After a submit: the run's entry (no exit yet), keyed by run name and Slurm job."""
    entry = {
        "run": c.name,
        "slurm_job": c.sess.get("slurm_job"),
        "host": c.host,
        "place": trust_place.of_host(c.conf),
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
    envelope = _keep_envelope(c) if c.mode == "burnin" and v in ("green", "yellow") else None
    warned = finding_lines(verdict, "yellow")
    probe = {"run": c.name, "slurm_job": c.sess.get("slurm_job")}
    with editing(c.repo.state) as data:
        # a run proves the key it was submitted under, never the spec's key at pull time
        key = _submitted_key(data["keys"], probe) or c.trust_key
        rec = data["keys"].setdefault(key, {"spec": _rel(c), "runs": []})
        entry = next((r for r in rec["runs"] if _same(r, probe)), None)
        if entry is None:  # launched before trust was kept: record it now
            entry = {**probe, "host": c.host, "mode": c.mode, "submitted": None}
            rec["runs"].append(entry)
        entry.update(finished=time.strftime("%Y-%m-%dT%H:%M:%S%z"), exit=code, verdict=v)
        entry["report"] = verdict
        if ran := steps_ran(verdict):
            entry["steps_ran"] = ran  # a resumed run is judged on these alone
        if warned:
            entry["warnings"] = warned  # drift against the baseline: on the record, never a block
        if envelope:
            entry["envelope"] = envelope
        st = level_of(rec)
        level = st.level
    if key != c.trust_key:
        say(
            f"trust: {c.name} was submitted under key {key}; credited there, not to {c.trust_key} "
            "(the spec changed since: run this mode again with --rerun to prove the new key)"
        )
    for w in warned:
        say(f"trust: warning: {w} (drift against the baseline: recorded, not blocking)")
    if v == "unjudged" and code == 0:
        if c.mode == "full":
            say(f"trust: warning: an unjudged full run does not make {c.trust_key} trusted")
        else:
            say(f"trust: warning: {c.mode} counted green unjudged (exit 0, no job-doctor verdict)")
    if spec.ladder_exempt(c.job):  # its level never gates it: say what it is instead
        say(f"trust: {c.mode} {v}, exit {code}; outside the trust ladder (declared)")
        return
    danger = f"; open danger: {st.danger}" if st.danger else ""
    # a failed exit proves nothing, whatever the job doctor saw: never print it as green
    outcome = f"{v}, exit {code}" if code == 0 else f"failed, exit {code} (job doctor: {v})"
    say(f"trust: {c.mode} {outcome}; key {key} is {level}{danger}")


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


def other_settings(c: Ctx) -> str | None:
    """The trust key a finished run went under, when that is not a key of the spec as it is now."""
    probe = {"run": c.name, "slurm_job": c.sess.get("slurm_job")}
    key = _submitted_key(load(c.repo.state)["keys"], probe)
    return key if key and key not in (c.trust_key, *c.prior_keys) else None


def _submitted_key(keys: dict[str, Any], probe: dict[str, Any]) -> str | None:
    """The trust key whose runs hold this run's submit entry, if any. A host with no Slurm gives
    no job number, so a `--rerun` after a spec change matches its earlier entry too, under the old
    key: the newest submission is this run's."""
    held = [
        (r.get("submitted") or "", n, k)
        for n, (k, rec) in enumerate(keys.items())
        for r in rec.get("runs", [])
        if _same(r, probe)
    ]
    return max(held)[2] if held else None


def _same(a: dict[str, Any], b: dict[str, Any]) -> bool:
    return a.get("run") == b.get("run") and a.get("slurm_job") == b.get("slurm_job")


def _rel(c: Ctx) -> str:
    try:
        return str(c.job_file.resolve().relative_to(c.repo.root.resolve()))
    except ValueError:
        return str(c.job_file)


def overrides(runs: list[dict[str, Any]]) -> tuple[int, int, int]:
    """(skipped, full runs, skipped in a row at the end) over a key's full runs."""
    full = [r for r in runs if r.get("mode") == "full" and not r.get("rejudged_by")]
    skipped = [bool(r.get("skip_ladder")) for r in full]
    streak = 0
    for was in reversed(skipped):
        if not was:
            break
        streak += 1
    return sum(skipped), len(full), streak


def _say_overrides(rec: dict[str, Any], reason: str) -> None:
    """On a `--skip-ladder`: when the key's last full run also skipped the ladder, this is the
    second in a row, so the rule or the spec is wrong, not the run."""
    skipped, total, streak = overrides(list(rec.get("runs", [])))
    if streak >= 1:
        say(
            f"trust: --skip-ladder twice in a row on this key ({skipped + 1} of {total + 1} full "
            "runs skipped the ladder): the rule or the spec is wrong, not the run. Ticket it: "
            f"what blocked the gate, and why a smoke and burn-in cannot clear it. ({reason})"
        )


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
    if st.danger:
        lines.append(f"open danger (a burn-in without a red finding clears it): {st.danger}")
    skipped, total, streak = overrides(runs)
    if skipped:
        lines.append(f"overrides: {skipped} of {total} full runs skipped the ladder")
    if streak >= 2:
        lines.append(
            f"the ladder was skipped {streak} full runs in a row: the rule or the spec is wrong, "
            "not the runs. Ticket it"
        )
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
        ran = f"  steps: {', '.join(r['steps_ran'])}" if r.get("steps_ran") else ""
        warn = f"  warnings: {', '.join(r['warnings'])}" if r.get("warnings") else ""
        lines.append(
            f"  {r['mode']:<6} {r['run']} slurm {r.get('slurm_job')} {when} {exit_code} "
            f"{r.get('verdict') or '-'}{ran}{skip}{warn}{note}"
        )
        if profile := speed.profile_line(r.get("report")):
            lines.append(f"         profile: {profile}")
    return "\n".join(lines)
