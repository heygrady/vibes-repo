"""What ties a job file to one machine or carries a login, for `vibes-scheduler doctor`.

Warnings, never failures: job files that do these things run today. They are here and not in
repo-doctor because the evidence is here: the spec, its scripts and the repo's hosts file, which
repo-doctor does not read.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from pathlib import Path, PurePosixPath
from typing import Any

from . import leftovers, system
from .transfer import expand_paths

# A file by one of these names is a login. Names alone: nothing is opened or printed.
SECRET_FILE = re.compile(
    r"\.env(\.(?!example|sample|template)[\w-]+)?|\.netrc|rclone\.conf|id_(rsa|ed25519|ecdsa)"
    r"|.*\.(pem|p12)|(.*[-_.])?(credentials?|service[-_]account)([-_.].*)?\.json",
    re.IGNORECASE,
)
PROSE = {"about", "checkpoint", "authorization", "not_on", "drive_reason", "ladder_reason"}
SECRET_FOLDER = {"keys", "secrets", "credentials", ".ssh"}
DRIVE_PATH = re.compile(r"/content/drive\b|\bgdrive[\w-]*:|\brclone\s+(copy|copyto|sync|move|cat)")


def credentials(root: Path, job: dict[str, Any]) -> list[str]:
    """Uploaded files that are logins, by name. A path still holding a `${VAR}` is skipped."""
    found: set[str] = set()
    for up in job.get("uploads") or []:
        base = root / str(up.get("root", "."))
        for item in up.get("paths") or []:
            if "${" in item or "${" in str(base):
                continue
            path = PurePosixPath(item)
            folders = {*PurePosixPath(str(up.get("root", "."))).parts, *path.parts[:-1]}
            held = SECRET_FOLDER & folders and path.suffix in (".json", ".key", "")
            if SECRET_FILE.fullmatch(path.name) or (held and (base / item).is_file()):
                found.add(item)
            elif (base / item).is_dir():
                try:
                    inside = expand_paths(base, [item], up.get("exclude", []))
                except ValueError:
                    continue
                found |= {f for f in inside if SECRET_FILE.fullmatch(PurePosixPath(f).name)}
    return sorted(found)


def host_homes(hosts: dict[str, Any]) -> list[str]:
    """The home folder each host's `root` is in: `/home/<user>`, `/Users/<user>`, `/root`, and
    Colab's `/content`."""
    roots = [
        str(h.get("root") or ("/content" if h.get("kind") == "colab" else ""))
        for h in hosts.values()
    ]
    homes = [re.match(r"/(?:home|Users)/[^/]+|/(?:root|content)(?=/|$)", r) for r in roots]
    return sorted({m[0] for m in homes if m})


def candidates(job: dict[str, Any], hosts: dict[str, Any]) -> dict[str, Any]:
    """The hosts `not_on` leaves."""
    said = job.get("not_on")
    never = said if isinstance(said, dict) else {}
    return {
        name: raw
        for name, raw in hosts.items()
        if name not in never and str(raw.get("kind") or "slurm") not in never
    }


def _strings(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict | list):
        for item in value.values() if isinstance(value, dict) else value:
            yield from _strings(item)


def spec_homes(job: dict[str, Any], hosts: dict[str, Any]) -> list[str]:
    """Host homes the spec's own fields name (not its prose)."""
    fields = {k: v for k, v in job.items() if k not in PROSE}
    text = "\n".join(_strings(fields))
    return [h for h in host_homes(hosts) if re.search(re.escape(h) + r"(?![\w.-])", text)]


def container_hosts(hosts: dict[str, Any]) -> list[str]:
    """The hosts that run containers: a Slurm host unless its entry says no (matching.facts)."""
    return [
        name
        for name, raw in hosts.items()
        if raw.get("containers", str(raw.get("kind") or "slurm") == "slurm")
    ]


def fixed_paths(texts: dict[str, str], hosts: dict[str, Any], on_drive: bool = True) -> list[str]:
    """`<script>: <what>` for each script naming a host's home, or Drive in a Drive job."""
    homes = [re.escape(h) + r"(?![\w.-])" for h in host_homes(hosts)]
    parts = [*([DRIVE_PATH.pattern] if on_drive else []), *homes]
    if not parts:
        return []
    named = re.compile("|".join(parts))
    out = []
    for name, text in texts.items():
        for line in text.splitlines():
            hit = None if line.lstrip().startswith("#") else named.search(line)
            if hit:
                out.append(f"{name}: {hit[0].strip()}")
                break
    return out


def warnings(
    root: Path, job: dict[str, Any], texts: dict[str, str], hosts: dict[str, Any]
) -> list[str]:
    out = [
        f"uploads a login, {path}: a login stays on its own machine; read and write Drive with a "
        "`drive` section, which uses the host's own"
        for path in credentials(root, job)
    ]
    may = candidates(job, hosts)
    if job.get("not_on") and len(may) < 2:  # it says why it belongs to one host
        return out
    fix = (
        "a `drive` job's script reads $DRIVE_IN_<NAME> and writes to outputs_dir"
        if job.get("drive")
        else "use $JOB_DIR, $SCRATCH, $ASSET_<NAME> or a `drive` input"
    )
    named = [f"the spec: {home}" for home in spec_homes(job, may)]
    named += fixed_paths(texts, may, bool(job.get("drive")))
    out += [f"{what}: {fix}; naming the place ties it to one host" for what in named]
    out += [
        f"{folder}: no upload, asset, `drive` read or script of this job puts it there, so the job "
        "runs only where another job left it: register it as an asset or add a `drive` read"
        for folder in leftovers.left_by_another(root, job)
    ]
    boxes = container_hosts(may)
    box = (job.get("host") or {}).get("container")
    if box and len(boxes) < len(may):
        only = f"host.container: only {', '.join(boxes) or 'no host'} runs containers; "
        names = list_for(root, box)
        if names:
            listed = json.dumps(names)
            out.append(
                f'{only}{box["build"]} only installs packages, so `"system": {listed}` in its '
                "place does the same on every host"
            )
        else:
            out.append(
                f"{only}an `environment` recipe, with `host.system` for the system packages it "
                "needs, runs on every host"
            )
    return out


def list_for(root: Path, box: Any) -> list[str] | None:
    """The `host.system` list that replaces this `host.container`, or None."""
    path = root / str(box["build"]) if isinstance(box, dict) and box.get("build") else None
    return system.replaces(path.read_text()) if path and path.is_file() else None
