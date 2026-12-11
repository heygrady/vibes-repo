"""The syntax pass (`bash -n`) over every script the launcher generates: the batch drivers (plain,
container, container build), the environment-build script, the replica verify script, and every
remote command the other selftest scenarios send (the `LocalShell` here checks each one first)."""

from __future__ import annotations

import subprocess

import pytest
from vibes_scheduler.assets import verify_script
from vibes_scheduler.driver import driver
from vibes_scheduler.environment import build_script
from vibes_scheduler.health import ghost_scan
from vibes_scheduler.watch import Watch, doctor_command, status_snippet

WATCH = Watch(
    telemetry_dir="/r/runs/n/out/telemetry", host_core="/opt/hc/host-core",
    plan="python plan.py --dry-run 'x'", plan_dir="/r/runs/n/out/plan",
)  # fmt: skip

PATH = ["/opt/bin", "/usr/bin"]
SCRIPTS = {
    "driver": driver("/r/runs/n", "/r", PATH, 1, None),
    "driver-container": driver("/r/runs/n", "/r", PATH, 1, "localhost/x:1", assets_home="/r/a"),
    "driver-build": driver("/r/runs/n", "/r", PATH, 1, "localhost/x:1", build=True),
    "driver-watched": driver("/r/runs/n", "/r", PATH, 1, None, watch=WATCH),
    "driver-container-watched": driver("/r/runs/n", "/r", PATH, 1, "localhost/x:1", watch=WATCH),
    "job-doctor": doctor_command("/opt/hc/host-core", "/r/runs/n/out/telemetry"),
    "status-judge": f"for d in /r/runs/*/; do s=x; {status_snippet('/opt/hc/host-core')}done",
    "build": build_script("/r/runs/n", PATH),
    "verify": verify_script("/r/assets/corpus/v1", "/r/assets/corpus/v1.partial"),
    "ghost-scan": ghost_scan("-j 42"),
}


@pytest.mark.parametrize("name", sorted(SCRIPTS))
def test_generated_script_parses(name: str) -> None:
    done = subprocess.run(["bash", "-n"], input=SCRIPTS[name], capture_output=True, text=True)
    assert done.returncode == 0, f"{name}: {done.stderr}"
