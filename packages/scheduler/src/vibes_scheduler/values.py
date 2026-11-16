"""Literal job substitutions with optional `${KEY:-default}` values; never shell evaluation."""

from __future__ import annotations

import re
from typing import Any

_VALUE = re.compile(r"\$\{([A-Za-z_][A-Za-z_0-9]*)(?::-([^}]*))?\}")


def subst(obj: Any, values: dict[str, str]) -> Any:
    """Resolve supplied values and defaults recursively; a missing required placeholder stays."""
    if isinstance(obj, str):

        def replace(match: re.Match[str]) -> str:
            key, default = match.groups()
            return values.get(key, default if default is not None else match[0])

        return _VALUE.sub(replace, obj)
    if isinstance(obj, list):
        return [subst(x, values) for x in obj]
    if isinstance(obj, dict):
        return {k: subst(v, values) for k, v in obj.items()}
    return obj
