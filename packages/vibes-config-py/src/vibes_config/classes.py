"""The environment classes, kept in step with vibes.schema.json and the TS ENV_CLASSES by tests."""

from __future__ import annotations

import re
from dataclasses import dataclass

CLASSES: tuple[str, ...] = ("local", "worker", "cloud", "ci", "app", "agent")

_NAME = re.compile(r"^[a-z0-9][a-z0-9-]*$")


@dataclass(frozen=True)
class EnvName:
    """An environment: its class and, for a named instance (``worker:5090``), the name."""

    cls: str
    key: str
    name: str | None = None


def parse_env_name(key: str) -> EnvName | None:
    """``worker:5090`` -> worker named 5090; None unless it is ``<class>`` or ``<class>:<name>``."""
    parts = key.split(":")
    if len(parts) > 2 or parts[0] not in CLASSES:
        return None
    if len(parts) == 1:
        return EnvName(cls=parts[0], key=key)
    return EnvName(cls=parts[0], key=key, name=parts[1]) if _NAME.match(parts[1]) else None
