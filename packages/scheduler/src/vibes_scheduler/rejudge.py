"""`trust rejudge`: the current job doctor over a recorded run's pulled telemetry (docs/spec.md,
the trust ladder: re-judging a run).

- **What.** A run judged by an older doctor (before step-aware judging, say) keeps its old verdict
  in the trust file. `rejudge` runs `host-core job-doctor` locally (`--host-core`, default
  `host-core` on PATH) over the run's local copy of its telemetry (`<download_to>/telemetry`, or
  `--telemetry DIR`), with `--steps FILE` when given (an older run's step marks, reconstructed),
  else the `steps.jsonl` beside the telemetry when the run wrote one.
- **The record.** The new verdict is a new entry inserted beside the old one: `rejudged: true`,
  `rejudged_at`, `doctor` (`host-core --version`), `previous` (the old verdict and line), `steps`
  (the marks file when given). The old entry stays, marked `rejudged_by` (the new entry's time)
  so the level skips it; the level is then computed by the normal rules. Nothing is bypassed: the
  verdict is the doctor's. A full run is judged against the envelope the key held before it; a
  burn-in re-judged green keeps its new envelope like a pulled one.
"""

from __future__ import annotations

import shutil
import tempfile
import time
from pathlib import Path
from typing import Any

from . import processes, trust
from .host import Ctx
from .log import die, say
from .repo import Repo
from .watch import TELEMETRY, TELEMETRY_FILE


def _pick(runs: list[dict[str, Any]], run: str) -> int:
    """The index of the run's current entry (not superseded by a re-judge), by run name or
    Slurm job."""
    found = [
        i
        for i, r in enumerate(runs)
        if not r.get("rejudged_by") and run in (r.get("run"), str(r.get("slurm_job")))
    ]
    if not found:
        die(f"trust: no recorded run {run!r} for this key (`trust JOB.json` lists them)")
    if len(found) > 1:
        names = ", ".join(f"{runs[i]['run']} slurm {runs[i].get('slurm_job')}" for i in found)
        die(f"trust: {run!r} names several runs ({names}): give the Slurm job")
    return found[0]


def _doctor_version(host_core: str) -> str:
    argv = [host_core, "--version"]
    out = processes.runner.run(argv, capture_output=True, text=True, check=False)
    if out.returncode != 0 or not out.stdout.strip():
        say(f"trust: warning: {host_core} --version said nothing; the doctor is recorded unknown")
        return "host-core (version unknown)"
    return out.stdout.strip()


def rejudge(
    repo: Repo,
    job_file: Path,
    values: dict[str, str],
    run: str,
    *,
    steps: Path | None = None,
    telemetry: Path | None = None,
    host_core: str = "host-core",
) -> int:
    """Re-judge a recorded run (the module docstring); 0 when judged, 1 when the doctor failed."""
    key = trust.key_for(repo.root, job_file, values)
    trust.carry_priors(repo.state, key, trust.prior_keys_for(repo.root, job_file, values))
    runs = trust.key_runs(repo.state, key)
    entry = runs[_pick(runs, run)]
    if entry.get("exit") is None:
        die(f"trust: {entry['run']} has no exit recorded (running or never pulled): pull it first")
    exe = shutil.which(host_core)
    if not exe:
        die(f"trust: {host_core} not found: pass --host-core, or install host-core (vibes-model)")
    mode = str(entry.get("mode") or "full")
    if telemetry is None:
        c = Ctx(repo, job_file, entry.get("host"), values, mode=mode)
        telemetry = c.local_root / TELEMETRY
    tfile = telemetry / TELEMETRY_FILE
    if not tfile.is_file():
        die(f"trust: no telemetry at {tfile} (pull the run, or pass --telemetry DIR)")
    if steps is not None and not steps.is_file():
        die(f"trust: no step marks at {steps}")
    cmd = [exe, "job-doctor", str(tfile)]
    if steps is not None:
        cmd += ["--steps", str(steps)]
    rec = trust.load(repo.state)["keys"][key]
    before = rec["runs"][: rec["runs"].index(entry)]
    envelope = trust.standing(before, "provisional" if rec.get("inherits") else "untrusted")
    if mode == "full" and envelope.envelope and (repo.state / envelope.envelope).is_file():
        cmd += ["--baseline", str(repo.state / envelope.envelope)]
    with tempfile.TemporaryDirectory() as tmp:
        out_env = Path(tmp) / "envelope.json"
        if mode == "burnin":
            cmd += ["--envelope-out", str(out_env)]
        done = processes.runner.run(cmd, capture_output=True, text=True, check=False)
        if done.returncode not in (0, 1) or not done.stdout.startswith("status:"):
            say(f"trust: job-doctor failed ({done.returncode}): {done.stderr.strip()}")
            return 1
        report = done.stdout.strip()
        line = report.splitlines()[0]
        verdict = trust.word(line)
        kept = None
        if mode == "burnin" and verdict in ("green", "yellow") and out_env.is_file():
            rel = f"{trust.ENVELOPES}/{key}-{entry.get('slurm_job') or 'run'}-rejudged.json"
            (repo.state / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(out_env, repo.state / rel)
            kept = rel
    print(report)
    return _record(repo, key, entry, report, verdict, _doctor_version(exe), steps, kept)


def _record(
    repo: Repo,
    key: str,
    entry: dict[str, Any],
    report: str,
    verdict: str,
    doctor: str,
    steps: Path | None,
    envelope: str | None,
) -> int:
    """Insert the re-judged entry beside the old one, mark the old one, say the key's level."""
    at = time.strftime("%Y-%m-%dT%H:%M:%S%z")
    new = {k: v for k, v in entry.items() if k not in ("rejudged_by", "envelope", "previous")}
    new.update(
        verdict=verdict,
        report=report,
        rejudged=True,
        rejudged_at=at,
        doctor=doctor,
        previous={"verdict": entry.get("verdict"), "report": entry.get("report")},
    )
    if steps is not None:
        new["steps"] = str(steps)
    if envelope:
        new["envelope"] = envelope
    warned = trust.finding_lines(report, "yellow")
    if warned:
        new["warnings"] = warned
    with trust.editing(repo.state) as data:
        runs = data["keys"][key]["runs"]
        i = _pick(runs, str(entry.get("slurm_job") or entry["run"]))
        runs[i]["rejudged_by"] = at
        runs.insert(i + 1, new)
        level = trust.level_of(data["keys"][key]).level
    say(
        f"trust: rejudged {entry['mode']} {entry['run']} (slurm {entry.get('slurm_job')}): "
        f"{entry.get('verdict')} -> {verdict} ({doctor}); key {key} is {level}"
    )
    return 0
