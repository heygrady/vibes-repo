"""How the driver watches a run and how the launcher judges it (docs/scheduler.md, job health).

- **Telemetry.** By default `run.sh` runs under `host-core sample --out <outputs_dir>/telemetry`
  with the host-core executable the host entry names (`host_core` in hosts.json). The folder sits
  in the job's outputs, so the final pull brings it home with the rest.
- **Judging.** `judge` runs `host-core job-doctor` on the host over that folder's
  `telemetry.jsonl` (the host has host-core whenever it sampled; the Mac may not) and keeps the
  report as `job-doctor.txt` beside it, so the pull carries both. Never fails a job.
- **The plan step.** `plan_command` runs before `run.sh`; its stdout is kept as
  `<outputs_dir>/plan/plan.txt`, and the line `PLAN_SENTINEL` ends the job ok without the run.
"""

from __future__ import annotations

import shlex
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import spec
from .log import say

TELEMETRY = "telemetry"  # the folder under outputs_dir
TELEMETRY_FILE = "telemetry.jsonl"
REPORT = "job-doctor.txt"
PLAN = "plan"  # the folder under outputs_dir
PLAN_FILE = "plan.txt"
PLAN_SENTINEL = "[plan] nothing to run"
POINTER = "TELEMETRY"  # in the run folder: where its telemetry lives (`status` reads it)
DRIVER_FOLDERS = (TELEMETRY, PLAN)  # folders the driver writes: never the job's own results


@dataclass(frozen=True)
class Watch:
    """What the driver adds around `run.sh`: `telemetry` is "sample", "off" or "self";
    `host_core` the executable on the host (None: not configured); `plan` the plan command."""

    telemetry: str = "sample"
    telemetry_dir: str = ""
    host_core: str | None = None
    reason: str = ""
    plan: str | None = None
    plan_dir: str = ""


def base_dir(job: dict[str, Any], remote: str) -> str:
    """Where the driver's folders go: the job's `outputs_dir` (pulled), else the run folder."""
    return str(job.get("outputs_dir") or "").strip() or remote


def telemetry_dir(job: dict[str, Any], remote: str) -> str:
    return f"{base_dir(job, remote)}/{TELEMETRY}"


def watch_for(job: dict[str, Any], remote: str, host_core: str | None) -> Watch:
    """The job's `Watch`, from its spec fields and the host's `host_core`."""
    return Watch(
        telemetry=spec.telemetry_mode(job),
        telemetry_dir=telemetry_dir(job, remote),
        host_core=host_core or None,
        reason=" ".join(str(job.get("telemetry_reason") or "").split()),
        plan=job.get("plan_command") or None,
        plan_dir=f"{base_dir(job, remote)}/{PLAN}",
    )


def sampler_lines(w: Watch) -> str:
    """Shell that sets the `sample` array (the command prefix for the run, empty when unsampled)
    and says in one `[driver]` line how the run is watched. A host without host-core runs the
    job unsampled: telemetry never fails a job."""
    if w.telemetry == "off":
        return f"sample=()\necho {shlex.quote(f'[driver] telemetry off (declared): {w.reason}')}"
    if w.telemetry == "self":
        return "sample=()\necho '[driver] telemetry: the run script samples itself'"
    if not w.host_core:
        return (
            "sample=()\necho '[driver] telemetry off: the host entry names no host_core; "
            "running unsampled'"
        )
    hc, out = shlex.quote(w.host_core), shlex.quote(w.telemetry_dir)
    missing = f"[driver] telemetry off: host-core not found at {w.host_core}; running unsampled"
    return f"""sample=()
if command -v {hc} >/dev/null 2>&1; then
  sample=({hc} sample --out {out} --)
  echo "[driver] telemetry: {w.telemetry_dir}/{TELEMETRY_FILE}"
else
  echo {shlex.quote(missing)}
fi"""


def plan_lines(command: str, plan_dir: str, bound: str = "") -> str:
    """Shell that runs the plan command (stdout kept as `plan.txt` and echoed to the log), sets
    `rc` to its code and `skip=1` when it printed `PLAN_SENTINEL`."""
    d = shlex.quote(plan_dir)
    prefix = f"{bound} " if bound else ""
    return f"""mkdir -p {d}
echo "[driver] plan $(date -u +%FT%TZ)"
{prefix}bash -c {shlex.quote(command)} > {d}/{PLAN_FILE}
rc=$?
cat {d}/{PLAN_FILE}
if [ $rc = 0 ] && grep -qxF {shlex.quote(PLAN_SENTINEL)} {d}/{PLAN_FILE}; then
  echo "[driver] the plan says nothing to run: done without run.sh"
  skip=1
fi"""


def doctor_command(host_core: str, tdir: str) -> str:
    """The remote command that judges a telemetry folder: `@@none` when it holds no telemetry,
    `@@nohc` when host-core is missing, else `@@<exit code>` then the report (also written to
    `job-doctor.txt` beside the telemetry)."""
    t, hc = shlex.quote(tdir), shlex.quote(host_core)
    return (
        f"[ -f {t}/{TELEMETRY_FILE} ] || {{ echo @@none; exit 0; }}; "
        f"command -v {hc} >/dev/null 2>&1 || {{ echo @@nohc; exit 0; }}; "
        f"{hc} job-doctor {t}/{TELEMETRY_FILE} > {t}/{REPORT}.tmp 2>&1; rc=$?; "
        f"mv {t}/{REPORT}.tmp {t}/{REPORT}; echo @@$rc; cat {t}/{REPORT}"
    )


def judge(
    sh: Callable[[str, float], tuple[int, str]], job: dict[str, Any], remote: str,
    host_core: str | None,
) -> str | None:  # fmt: skip
    """Run job-doctor on the host over the job's telemetry and print its verdict (and, when it
    found anything, its findings); return the verdict line, None when nothing was judged. Never
    raises and never changes an exit code."""
    mode = spec.telemetry_mode(job)
    if mode == "off":
        say(f"job-doctor: telemetry off (declared): {job.get('telemetry_reason')}")
        return None
    tdir = telemetry_dir(job, remote)
    if not host_core:
        say("job-doctor: the host entry names no host_core; telemetry not judged")
        return None
    rc, out = sh(doctor_command(host_core, tdir), 120)
    head, _, report = out.partition("\n")
    head = head.strip()
    if rc != 0 or not head.startswith("@@"):
        say(f"job-doctor: the host could not be read (ssh {rc}); not judged")
        return None
    if head == "@@none":
        say(f"job-doctor: no telemetry at {tdir}/{TELEMETRY_FILE}; not judged")
        return None
    if head == "@@nohc":
        say(f"job-doctor: host-core not found on the host at {host_core}; not judged")
        return None
    lines = report.strip().splitlines() or ["(empty report)"]
    if head not in ("@@0", "@@1"):
        say(f"job-doctor failed ({head[2:]}): {lines[-1]}")
        return None
    say(f"job-doctor: {lines[0]} ({tdir}/{REPORT})")
    for line in lines[1:]:
        say(f"  {line}")
    return lines[0]


def status_snippet(host_core: str | None) -> str:
    """Shell for `status`'s run loop: appends a running run's job-doctor verdict (`$d` the run
    folder, `$s` its line) when its `TELEMETRY` pointer names a folder holding telemetry."""
    if host_core:
        hc = shlex.quote(host_core)
        report = f'{{ {hc} job-doctor "$t/{TELEMETRY_FILE}" 2>&1; }} | head -1'
        verdict = f's="$s; job-doctor: $({report})"'
    else:
        verdict = 's="$s; telemetry kept, not judged (no host_core)"'
    return (
        f"t=$(cat $d/{POINTER} 2>/dev/null); "
        f'if [ -n "$t" ] && [ -f "$t/{TELEMETRY_FILE}" ]; then {verdict}; '
        'else s="$s; no telemetry"; fi; '
    )


def plan_skipped(local_plan: Path) -> bool:
    """True when a pulled `plan.txt` holds `PLAN_SENTINEL` (the job ran nothing, on purpose)."""
    try:
        return PLAN_SENTINEL in local_plan.read_text().splitlines()
    except OSError:
        return False
