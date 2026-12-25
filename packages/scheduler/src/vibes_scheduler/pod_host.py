"""What a freshly booked pod gets over ssh before a job: the tools the driver calls, a guard that
ends an idle pod, and the check for the owner's Drive login. No credential is ever sent."""

from __future__ import annotations

import shlex
import time
from typing import TYPE_CHECKING

from . import detached, system
from .log import die, say

if TYPE_CHECKING:
    from .host import Ctx

IDLE_MIN = 30  # the guard ends a pod on which nothing has run for this long
LOGIN_WAIT_MIN = 20
LOGIN_POLL_S = 20
GUARD = "pod-guard.sh"

# Each line only when the tool is missing: a reused pod passes in a second.
TOOLS = f"""set -e
need=""
for t in rsync zstd rclone curl perl pgrep; do command -v $t >/dev/null || need="$need $t"; done
if [ -n "$need" ]; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq >/dev/null
  apt-get install -y -qq $(echo "$need" | sed 's/pgrep/procps/') >/dev/null
fi
{system.UV_INSTALL}
echo ready
"""


def guard(root: str) -> str:
    """The script that ends the pod from inside: the machine that launched the job may be asleep.

    RunPod gives each pod a key that can only act on itself. An ssh shell does not see it, so it is
    read from the first process. The two spellings are the new and the old `runpodctl`; stopping
    erases the container disk, which is the only disk a booking asks for, so nothing is billed."""
    return f"""#!/bin/bash
# vibes-scheduler: end this pod once nothing has run on it for {IDLE_MIN} minutes
echo $$ > "$0.pid"
last=$(date +%s)
while sleep 60; do
  if [ -n "$({detached.live_runs_script(root)})" ] || pgrep -x "rsync|tar" >/dev/null; then
    last=$(date +%s)
  fi
  [ $(( $(date +%s) - last )) -lt {IDLE_MIN * 60} ] && continue
  while IFS='=' read -r -d '' k v; do
    case $k in RUNPOD_API_KEY|RUNPOD_POD_ID) export "$k=$v";; esac
  done < /proc/1/environ
  runpodctl pod stop "$RUNPOD_POD_ID" || runpodctl stop pod "$RUNPOD_POD_ID"
done
"""


def prepare(c: Ctx) -> None:
    """Tools and guard; safe to repeat on a pod that has them."""
    rc, out = c.sh(TOOLS, 600)
    if rc != 0 or not out.strip().endswith("ready"):
        die(f"the pod's tools did not install ({rc}): {out.strip()[-300:]}")
    here = f"{c.root}/{GUARD}"
    c.sess.remote.send(f"mkdir -p {c.root}/runs && cat > {here}", guard(c.root).encode())
    alive = f'kill -0 "$(cat {here}.pid 2>/dev/null)" 2>/dev/null'
    rc, _ = c.sh(
        f"{alive} || {{ setsid bash {here} > {here}.log 2>&1 </dev/null & sleep 1; }}; {alive}", 30
    )
    if rc != 0:
        die(f"the pod's idle guard did not start ({rc})")


def has_login(c: Ctx) -> bool:
    remote = shlex.quote(f"{c.conf.rclone_remote}:")
    look = f"rclone listremotes | grep -qx {remote} && rclone lsf --max-depth 1 {remote} >/dev/null"
    return c.sh(look, 60)[0] == 0


def login_steps(c: Ctx) -> str:
    at = f"ssh://{c.conf.ssh}:{c.conf.port or 22}"
    risk = (
        "\n   This is a community pod: a stranger's machine would hold a login to all of the "
        "owner's Drive. A secure pod is the better choice for a Drive job"
        if c.conf.raw.get("cloud") == "community"
        else ""
    )
    return (
        "This job works with Drive and the pod has no login. Only the owner can give it one:\n"
        "   1. In Google's console, make a Desktop app client named for this pod and download its "
        "file (the google-drive skill, references/permissions.md, has the page)\n"
        "   2. In the owner's own terminal, then Allow in the browser: "
        f"bash .agents/skills/google-drive/scripts/add-machine.sh {at} <the file>\n"
        "   3. When the rental is over, delete that client in Google's console: that takes the "
        f"login back{risk}"
    )


def await_login(c: Ctx) -> None:
    """A `drive` job needs the owner's login on the pod: say how, wait a while, else refuse."""
    if not c.job.get("drive") or has_login(c):
        return
    say(login_steps(c))
    say(f"waiting up to {LOGIN_WAIT_MIN} min for the login; the pod costs money meanwhile")
    end = time.time() + LOGIN_WAIT_MIN * 60
    while time.time() < end:
        time.sleep(LOGIN_POLL_S)
        if has_login(c):
            say("the pod has its Drive login")
            return
    die(f"{c.name} not started: no Drive login on the pod after {LOGIN_WAIT_MIN} min")
