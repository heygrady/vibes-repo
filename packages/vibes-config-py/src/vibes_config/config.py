"""Reading vibes.json. Full validation against the schema is pkg-doctor's (``yarn check``)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from vibes_config.classes import EnvName, parse_env_name

CONFIG_FILE = "vibes.json"


@dataclass(frozen=True)
class Declared:
    """One ``environments`` entry: its parsed name and its facts."""

    env: EnvName
    entry: dict[str, Any]


def read_vibes_config(root: Path | str) -> dict[str, Any] | None:
    """``<root>/vibes.json`` as a dict, or None when there is none. Bad JSON raises ValueError."""
    path = Path(root) / CONFIG_FILE
    if not path.exists():
        return None
    try:
        raw = json.loads(path.read_text())
    except json.JSONDecodeError as error:
        raise ValueError(f"{path} is not JSON: {error}") from error
    if not isinstance(raw, dict) or not isinstance(raw.get("environments"), dict):
        raise ValueError(f"{path} has no environments object (pkg-doctor checks the rest)")
    return raw


def find_vibes_config(start: Path | str = ".") -> dict[str, Any] | None:
    """The nearest vibes.json at or above ``start``: commands run from anywhere in the repo."""
    here = Path(start).resolve()
    for folder in (here, *here.parents):
        if (folder / CONFIG_FILE).exists():
            return read_vibes_config(folder)
    return None


def declared_environments(config: dict[str, Any]) -> list[Declared]:
    """The environments the repo declares, parsed; keys that do not parse are left out."""
    out: list[Declared] = []
    for key, entry in config.get("environments", {}).items():
        env = parse_env_name(key)
        if env is not None:
            out.append(Declared(env=env, entry=entry if isinstance(entry, dict) else {}))
    return out


def declared_brands(config: dict[str, Any]) -> list[str]:
    """The brands the repo declares (``"brands"``), by package name; the TS tools load them."""
    brands = config.get("brands", [])
    if not isinstance(brands, list):
        return []
    return [b for b in brands if isinstance(b, str) and b]
