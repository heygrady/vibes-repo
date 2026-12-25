"""What a `runpod` entry in hosts.json says, and the record of the pod booked for it
(docs/runpod.md). Files alone: nothing here talks to RunPod.

The entry never holds a key, an address or a yes to a price: the address comes from the record of
the live pod, the key from the environment, and the yes from `run --book` each time.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any

NO_POD = "root@no-pod-is-booked.invalid"  # `.invalid` never resolves: ssh fails, and says why
ROOT = "/workspace/gpu-jobs"
PATH = ("/root/.local/bin", "/usr/local/bin", "/usr/bin", "/bin")
CLOUDS = ("secure", "community")
SETUP_H = 0.5  # the rental outlasts the job by this much: setup before it, filing after it


@dataclass(frozen=True)
class Entry:
    gpu: str  # RunPod's own name for the card
    image: str
    disk_gib: int
    max_usd_per_hour: float
    max_rental_hours: float
    cloud: str = "secure"
    min_cuda: str = "12.8"
    ram_gib: float | None = None
    cpus: float | None = None


def _over_zero(raw: dict[str, Any], key: str) -> float:
    value = raw.get(key)
    if isinstance(value, bool) or not isinstance(value, int | float) or value <= 0:
        raise ValueError(f"a runpod entry needs `{key}`, a number over 0; it says {value!r}")
    return float(value)


def entry(raw: dict[str, Any]) -> Entry:
    """The entry's fields; ValueError names the one that is missing or wrong."""
    for key in ("gpu", "image"):
        if not isinstance(raw.get(key), str) or not raw[key].strip():
            raise ValueError(f"a runpod entry needs `{key}` (docs/runpod.md)")
    cloud = raw.get("cloud", "secure")
    if cloud not in CLOUDS:
        raise ValueError(f"`cloud` is one of {', '.join(CLOUDS)}, got {cloud!r}")
    return Entry(
        gpu=raw["gpu"].strip(),
        image=raw["image"].strip(),
        disk_gib=int(_over_zero(raw, "disk_gib")),
        max_usd_per_hour=_over_zero(raw, "max_usd_per_hour"),
        max_rental_hours=_over_zero(raw, "max_rental_hours"),
        cloud=cloud,
        min_cuda=str(raw.get("min_cuda", "12.8")),
        ram_gib=raw.get("ram_gib"),
        cpus=raw.get("cpus"),
    )


def record_path(state: Path, host: str) -> Path:
    return state / f"pod-{host}.json"


def load(state: Path, host: str) -> dict[str, Any]:
    """The record of the pod booked for this host; empty when there is none."""
    try:
        return json.loads(record_path(state, host).read_text())
    except FileNotFoundError:
        return {}


def save(state: Path, host: str, record: dict[str, Any]) -> None:
    path = record_path(state, host)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(record, indent=2))
    tmp.replace(path)


def claim(state: Path, host: str, record: dict[str, Any]) -> bool:
    """Write the record before the booking; False when another run got there first."""
    path = record_path(state, host)
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        with path.open("x") as f:
            f.write(json.dumps(record, indent=2))
    except FileExistsError:
        return False
    return True


def forget(state: Path, host: str) -> None:
    record_path(state, host).unlink(missing_ok=True)


def place(
    state: Path, host: str, raw: dict[str, Any]
) -> tuple[str, str, tuple[str, ...], dict[str, Any]]:
    """(ssh target, root, path, the entry with the live pod's port) for `Repo.host`."""
    held = [k for k in ("ssh", "port", "api_key", "key", "book") if k in raw]
    if held:
        raise ValueError(
            f"a runpod entry does not take {', '.join(held)}: the address comes from the booked "
            "pod, the key from the environment, the yes to a price from `run --book`"
        )
    entry(raw)
    at = load(state, host).get("ssh") or {}
    conf = {**raw, "port": at["port"]} if at else raw
    target = f"{at['user']}@{at['host']}" if at else NO_POD
    return target, str(raw.get("root") or ROOT), tuple(raw.get("path") or PATH), conf
