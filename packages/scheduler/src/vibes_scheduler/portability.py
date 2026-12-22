"""What ties a job file to one machine or carries a login, for `vibes-scheduler doctor`.

Warnings, never failures: job files that do these things run today. They are here and not in
repo-doctor because the evidence is here: the spec, its scripts and the repo's hosts file, which
repo-doctor does not read.
"""

from __future__ import annotations

import re
from pathlib import Path, PurePosixPath
from typing import Any

from .transfer import expand_paths

# A file by one of these names is a login. Names alone: nothing is opened or printed.
SECRET_FILE = re.compile(
    r"\.env(\.(?!example|sample|template)[\w-]+)?|\.netrc|rclone\.conf|id_(rsa|ed25519|ecdsa)"
    r"|.*\.(pem|p12)|(.*[-_.])?(credentials?|service[-_]account)([-_.].*)?\.json",
    re.IGNORECASE,
)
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
    """The home folder each host's `root` is in: `/home/<user>`, `/Users/<user>`, `/root`."""
    roots = [str(h.get("root") or "") for h in hosts.values()]
    homes = [re.match(r"/(?:home|Users)/[^/]+|/root(?=/|$)", r) for r in roots]
    return sorted({m[0] for m in homes if m})


def fixed_paths(texts: dict[str, str], hosts: dict[str, Any]) -> list[str]:
    """`<script>: <what>` for each script line of a Drive job naming Drive or a host's home."""
    homes = [re.escape(h) + r"(?=/|\b)" for h in host_homes(hosts)]
    named = re.compile("|".join([DRIVE_PATH.pattern, *homes]))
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
    if job.get("drive"):
        out += [
            f"{what}: a `drive` job's script reads $DRIVE_IN_<NAME> and writes to outputs_dir; "
            "naming the place ties it to one host"
            for what in fixed_paths(texts, hosts)
        ]
    return out
