"""Design goal: on a fake host with a stub `host-core`, a spec climbs the proving ladder through
the launcher: its full run is refused while untrusted, a smoke run (its `modes.smoke` env) and a
time-boxed burn-in (its bound ending the run is a clean finish) make it provisional and keep the
burn-in's envelope, and the full run then stages that envelope and is judged against it, making
the spec trusted."""

from __future__ import annotations

import json

import pytest
from vibes_scheduler import commands, trust

# `sample` runs the command and writes a row; `job-doctor` logs its arguments, writes an
# envelope for `--envelope-out` and prints a green verdict
HOST_CORE = """#!/bin/bash
case "$1" in
  sample) out="$3"; shift 4; mkdir -p "$out"; "$@"; rc=$?
    echo "{\\"exit_code\\": $rc}" >> "$out/telemetry.jsonl"; exit $rc ;;
  job-doctor) echo "$@" >> "$(dirname "$2")/args.txt"
    while [ $# -gt 0 ]; do
      [ "$1" = --envelope-out ] && echo '{"ram_gib": 1.5, "samples": 4}' > "$2"; shift
    done
    echo "status: green (samples=4, fake)"; exit 0 ;;
esac
exit 2
"""

# a smoke run finishes its sample; a burn-in is stopped by its time box (timeout's code 124)
RUN = """if [ "$MODE_NAME" = burnin ]; then exit 124; fi
mkdir -p /workspace/job/out/part-1 && echo $SAMPLE > /workspace/job/out/part-1/sample \\
  && echo 0 > /workspace/job/out/part-1/DONE
"""


def test_a_spec_climbs_the_ladder_to_trusted(world, capsys) -> None:  # type: ignore[no-untyped-def]
    stub = world.bin / "host-core"
    stub.write_text(HOST_CORE)
    stub.chmod(0o755)
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["host_core"] = str(stub)
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    (world.repo_root / "jobs" / "run.sh").write_text(RUN)
    modes = {
        "smoke": {"env": {"SAMPLE": "0.05"}},
        "burnin": {"env": {"MODE_NAME": "burnin"}},
    }
    job = world.job(env={"SAMPLE": "1"}, modes=modes)

    full = world.ctx(job, proven=False)
    with pytest.raises(SystemExit):
        commands.run(full)
    assert "untrusted" in capsys.readouterr().err

    smoke = world.ctx(job, mode="smoke", proven=False)
    assert commands.run(smoke) == 0
    assert (smoke.local_root / "part-1" / "sample").read_text().strip() == "0.05"
    assert smoke.local_root.name == "t1-smoke"

    burnin = world.ctx(job, mode="burnin", proven=False)
    assert commands.run(burnin) == 0
    log = (world.host_root / "runs" / "t1-burnin" / "run.log").read_text()
    assert "burn-in time box reached (exit 124)" in log
    assert "--envelope-out" in (burnin.local_root / "telemetry" / "args.txt").read_text()
    runs = trust.key_runs(burnin.repo.state, burnin.trust_key)
    assert trust.standing(runs).level == "provisional"
    kept = burnin.repo.state / trust.standing(runs).envelope
    assert json.loads(kept.read_text())["ram_gib"] == 1.5

    full = world.ctx(job, proven=False)
    assert commands.run(full) == 0
    staged = world.host_root / "runs" / "t1" / "BASELINE.json"
    assert json.loads(staged.read_text())["ram_gib"] == 1.5
    assert f"--baseline {staged}" in (full.local_root / "telemetry" / "args.txt").read_text()
    assert (world.host_root / "runs" / "t1" / "MODE").read_text().strip() == "full"
    runs = trust.key_runs(full.repo.state, full.trust_key)
    assert [r["mode"] for r in runs] == ["smoke", "burnin", "full"]
    assert trust.standing(runs).level == "trusted"
    assert "is trusted" in capsys.readouterr().out
