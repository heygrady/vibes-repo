"""Literal job substitutions with optional `${KEY:-default}` values; never shell evaluation.

`subst` leaves a missing required `${KEY}` in place; `require_resolved` then refuses the job, so a
leftover never reaches an upload or a submit as literal text. No field is exempt: a job spec's own
`${...}` are all job values (shell variables belong in the staged scripts, not the spec)."""

from __future__ import annotations

import re
from typing import Any

_VALUE = re.compile(r"\$\{([A-Za-z_][A-Za-z_0-9]*)(?::-([^}]*))?\}")


def subst(obj: Any, values: dict[str, str]) -> Any:
    """Resolve supplied values and defaults recursively; a missing required placeholder stays
    (`require_resolved` is what refuses it)."""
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


def unresolved(obj: Any, path: str = "$") -> dict[str, list[str]]:
    """Required `${KEY}` placeholders left in `obj` (after `subst`): KEY -> where it sits."""
    found: dict[str, list[str]] = {}
    if isinstance(obj, str):
        for match in _VALUE.finditer(obj):
            if match[2] is None:
                found.setdefault(match[1], []).append(path)
    elif isinstance(obj, list):
        for i, x in enumerate(obj):
            for k, v in unresolved(x, f"{path}[{i}]").items():
                found.setdefault(k, []).extend(v)
    elif isinstance(obj, dict):
        for key, x in obj.items():
            for k, v in unresolved(x, f"{path}.{key}").items():
                found.setdefault(k, []).extend(v)
    return found


def require_resolved(obj: Any, spec: str) -> None:
    """Raise `ValueError` naming each unset required variable (and where) and the job spec.

    Optional values take a default (`${KEY:-}` is empty, `${KEY:-x}` is x), or pass `--set`."""
    found = unresolved(obj)
    if not found:
        return
    names = ", ".join(sorted(found))
    where = "; ".join(f"{k} at {', '.join(v[:3])}" for k, v in sorted(found.items()))
    raise ValueError(
        f"job spec {spec} has unset required variable(s) {names} ({where}): pass --set KEY=VALUE, "
        "or give the placeholder a default (`${KEY:-}` for empty)"
    )


NUMERIC = ("host", "plan", "max_hours")


def numbers(job: dict[str, Any]) -> dict[str, Any]:
    """The resource fields as numbers after `subst`: a `host`, `plan` or `max_hours` value that
    resolved to a numeric string (`"mem_gb": "${MEM_GB:-32}"` with `--set MEM_GB=48`) becomes
    that number, so one job file can size each launch and the headroom check still reads it."""

    def num(v: Any) -> Any:
        if isinstance(v, str) and re.fullmatch(r"-?\d+(\.\d+)?", v.strip()):
            return float(v) if "." in v else int(v)
        return v

    out = dict(job)
    for key in NUMERIC:
        if isinstance(out.get(key), dict):
            out[key] = {k: num(v) for k, v in out[key].items()}
        elif key in out:
            out[key] = num(out[key])
    return out
