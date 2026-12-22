"""An asset's home on Drive: `<driveRoot>/assets/<name>/<version>/` (docs/assets.md).

The host moves the bytes itself (`asset_host.py`), in a small Slurm CPU job where there is one.
`run` fetches a replica the host lacks; `assets fetch` does it ahead of time; `assets publish`
puts a host's verified replica on Drive, so what was once pushed from the Mac never is again.
"""

from __future__ import annotations

import shlex
from pathlib import Path

from vibes_store import drive

from . import asset_host, budget_host
from .assets import asset, registry, replica_path
from .drive_spec import login_problem, root_spec
from .log import die, say
from .repo import Host, Repo
from .ssh import Remote

STAGED = (
    (asset_host, "vibes_asset.py"), (drive, "vibes_drive.py"), (budget_host, "vibes_budget.py"),
)  # fmt: skip
TIMEOUT_MIN = 180
# What Slurm may cut a move's limit to, so it backfills into a gap before a job that waits for the
# whole machine (a fixed 3 h limit never fits one). A fetch: 15 min is over 30 GB. A publish: from
# its manifest, a file a second and 2 min per GB (measured twice as fast), plus 5 min.
FETCH_MIN = "15"
PUBLISH_MIN = (
    """$(awk '{n++; s+=$2} END {m=int(5+n/60+s/5e8); print (m<%d)?m:%d}' %s/MANIFEST.sha256)"""
)


def drive_path(name: str, version: str) -> str:
    return f"assets/{name}/{version}"


def reachable(conf: Host) -> bool:
    return login_problem(conf) is None


def command(conf: Host, step: str, name: str, version: str, home: str) -> str:
    """The shell line that runs one step on the host and prints what it said, then `rc=<n>`."""
    q = shlex.quote
    tools = f"{home}/.drive"
    dest = replica_path(home, name, version)
    mount = f"DRIVE_MOUNT={q(conf.gdrive_mount)} " if conf.gdrive_mount else ""
    limits = "".join(f"{k}={v} " for k, v in conf.disk_limits.items())
    work = (
        f"{limits}{mount}python3 {q(tools)}/vibes_asset.py {step} {q(root_spec(conf))} "
        f"{q(drive_path(name, version))} {q(dest)}"
    )
    out = f"{q(tools)}/{step}-{name}-{version}.out"
    if conf.is_detached:
        run = f"timeout {TIMEOUT_MIN}m bash -c {q(work)} > {out} 2>&1"
    else:
        least = (
            PUBLISH_MIN % (TIMEOUT_MIN, TIMEOUT_MIN, q(dest)) if step == "publish" else FETCH_MIN
        )
        run = (
            f"sbatch --wait --parsable --job-name=asset-{step}-{name} -c 4 --mem=4G "
            f"--time={TIMEOUT_MIN} --time-min={least} --output={out} --wrap {q(work)} >/dev/null"
        )
    return f"export PATH={':'.join(conf.path)}:$PATH; {run}; rc=$?; cat {out}; echo rc=$rc"


def move(
    repo: Repo, step: str, name: str, version: str,
    host: str | None = None, remote: Remote | None = None,
) -> int:  # fmt: skip
    """Run `fetch` or `publish` on the host; its exit code."""
    asset(repo, name)  # an unknown name stops here
    conf = repo.host(host)
    if not reachable(conf):
        die(str(login_problem(conf)))
    rem = remote or conf.remote()
    home = conf.asset_home(registry(repo)["home"])
    tools = shlex.quote(f"{home}/.drive")
    rem.run(f"mkdir -p {tools}", 30)
    for module, file in STAGED:
        rem.send(f"cat > {tools}/{file}", Path(str(module.__file__)).read_bytes())
    rc, out = rem.run(command(conf, step, name, version, home), TIMEOUT_MIN * 60 + 600)
    lines = out.strip().splitlines()
    for line in lines:
        if line.startswith("[assets]"):
            say(line)
    last = lines[-1] if lines else ""
    if rc != 0 or not last.startswith("rc="):
        say(f"[assets] {step} {name}@{version}: no answer from {conf.name}")
        return 1
    return int(last.removeprefix("rc="))


def fetch_missing(repo: Repo, host: str, remote: Remote, missing: list[str]) -> list[str]:
    """Fetch each `<name>@<version>` the host lacks from Drive; returns those still missing."""
    conf = repo.host(host)
    if not reachable(conf):
        return missing
    if conf.gdrive_mount:
        say("the assets come from Drive: it must be mounted on this host (waits up to an hour)")
    left = []
    for item in missing:
        name, _, version = item.partition("@")
        say(f"{item} is not on {conf.name}: fetching it from Drive")
        if move(repo, "fetch", name, version, host, remote) != 0:
            left.append(item)
    return left
