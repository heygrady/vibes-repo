"""Server jobs: a spec whose run script starts a server that stays up until it is stopped
(docs/spec.md, "Server jobs"). Owner (tecmo, 2026-12-14): "go with option 2, build the server job
kind".

A spec declares `serve: {health_url, probe, ready_minutes?}`. The launcher stages the job's run
script as `server.sh` and a wrapper (`wrapper`) as `run.sh`, so the driver runs the wrapper under
its usual bound and sampler. The wrapper starts the server, waits for `health_url`, then:

- **smoke:** runs `probe` against the healthy server, stops it, and exits with the probe's code;
- **burnin and full:** serves until `stop` asks it to end (the `SERVE_STOP` file in the run
  folder), exiting 0, or until the run's bound, which counts as a clean end for a server
  (`timebox`). A server that exits on its own, or never gets healthy, is a failure.

`stop` on a server job asks for a clean stop, waits for `DONE`, and pulls, so the run is recorded
on the trust ladder like any finished run.
"""

from __future__ import annotations

import shlex
import time
from typing import TYPE_CHECKING, Any

from .log import say

if TYPE_CHECKING:
    from .host import Ctx

STOP_FILE = "SERVE_STOP"  # in the run folder: `stop` asks the wrapper to end the server
HEALTHY_FILE = "SERVE_HEALTHY"  # in the run folder: written once the server answered its check
SERVER_SCRIPT = "server.sh"  # the job's own run script, staged beside the wrapper
READY_MINUTES = 20  # how long the server may take to answer its health check, by default
STOP_WAIT_SECONDS = 180  # how long `stop` waits for a clean end before it cancels


def is_server(job: dict[str, Any]) -> bool:
    return isinstance(job.get("serve"), dict)


def problem(job: dict[str, Any]) -> str | None:
    """The refusal for a `serve` field the launcher cannot honour; None when it is fine."""
    if "serve" not in job:
        return None
    serve = job["serve"]
    if not isinstance(serve, dict):
        return "`serve` must be an object: {health_url, probe, ready_minutes?}"
    for key in ("health_url", "probe"):
        value = serve.get(key)
        if not isinstance(value, str) or not value.strip():
            return f"`serve.{key}` must be a non-empty string"
    if '"' in serve["health_url"]:
        return "`serve.health_url` may not contain a double quote"
    ready = serve.get("ready_minutes", READY_MINUTES)
    if not isinstance(ready, (int, float)) or isinstance(ready, bool) or ready <= 0:
        return "`serve.ready_minutes` must be a positive number"
    unknown = sorted(set(serve) - {"health_url", "probe", "ready_minutes"})
    if unknown:
        return f"`serve` has unknown fields: {', '.join(unknown)}"
    return None


def wrapper(job: dict[str, Any], mode: str) -> str:
    """The run script the driver runs for a server job in MODE: start `server.sh`, wait for the
    health check, then probe and stop (smoke) or serve until stopped (burnin, full). The health
    URL and the probe are expanded in the job's environment (`$PORT` works)."""
    serve = job["serve"]
    tries = max(1, int(float(serve.get("ready_minutes", READY_MINUTES)) * 60 / 5))
    check = shlex.quote(f'curl -sf -o /dev/null --max-time 5 "{serve["health_url"]}"')
    probe = shlex.quote(serve["probe"])
    after = (
        f"""echo "[serve] probe: $(date -u +%FT%TZ)"
bash -c {probe}
rc=$?
echo "[serve] probe exit $rc; stopping the server"
stop_server
exit $rc"""
        if mode == "smoke"
        else f"""while kill -0 "$pid" 2>/dev/null; do
  if [ -e {STOP_FILE} ]; then
    echo "[serve] stop requested $(date -u +%FT%TZ)"
    stop_server
    exit 0
  fi
  sleep 5
done
wait "$pid"; rc=$?
echo "[serve] the server exited on its own (exit $rc)"
[ "$rc" = 0 ] && exit 1
exit "$rc\""""
    )
    return f"""#!/bin/bash
# vibes-scheduler server wrapper ({mode}): server.sh is the job's run script
rm -f {STOP_FILE} {HEALTHY_FILE}
bash {SERVER_SCRIPT} &
pid=$!
stop_server() {{
  kill -TERM "$pid" 2>/dev/null
  for _ in $(seq 60); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  kill -KILL "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null
}}
trap 'echo "[serve] signalled: stopping the server"; stop_server; exit 143' TERM INT
healthy=
for _ in $(seq {tries}); do
  if ! kill -0 "$pid" 2>/dev/null; then
    wait "$pid"; rc=$?
    echo "[serve] the server exited before it was healthy (exit $rc)"
    [ "$rc" = 0 ] && exit 1
    exit "$rc"
  fi
  if bash -c {check}; then healthy=1; break; fi
  sleep 5
done
if [ -z "$healthy" ]; then
  echo "[serve] not healthy after {serve.get("ready_minutes", READY_MINUTES)} min; stopping"
  stop_server
  exit 1
fi
echo "[serve] healthy $(date -u +%FT%TZ)"
touch {HEALTHY_FILE}
{after}
"""


def stop_cleanly(c: Ctx, wait_seconds: float = STOP_WAIT_SECONDS) -> bool:
    """A server job's clean stop (serve.py): ask its wrapper to end the server, then wait for
    DONE. True when it ended; False when it did not within the wait (the caller cancels it)."""
    c.sh(f"touch {c.remote}/{STOP_FILE}")
    say(f"{c.name}: asked the server to stop; waiting up to {wait_seconds} s")
    deadline = time.monotonic() + wait_seconds
    while time.monotonic() < deadline:
        rc, _ = c.sh(f"test -e {c.remote}/DONE", 30)
        if rc == 0:
            say(f"stopped {c.name} on {c.host}")
            return True
        time.sleep(min(5.0, wait_seconds))
    say(f"{c.name}: the server did not stop within {wait_seconds} s; cancelling it")
    return False
