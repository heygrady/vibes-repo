"""Explicit no-op: what an environment-sensitive command does in each environment class.

The Python twin of @heygrady/vibes-config's ``no-op.ts``; the rule is in the cli-feature skill.
A command declares, per class (``worker``) or instance (``worker:5090``), one of ``run``,
``queue:<class>``, ``read`` or ``no-op: <reason>``. A class with no entry is a refusal.
"""

from __future__ import annotations

import os
import re
import socket
import sys
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from vibes_config.classes import EnvName, parse_env_name
from vibes_config.config import declared_environments

FORMS = "run, queue:<class>, read or no-op: <reason>"

# The runtime signals, most specific first. Each names a class; none guesses a name.
SIGNALS: tuple[tuple[str, str], ...] = (
    ("SLURM_JOB_ID", "worker"),
    ("RUNPOD_POD_ID", "cloud"),
    ("GITHUB_ACTIONS", "ci"),
    ("CI", "ci"),
    ("VERCEL", "app"),
    ("CF_PAGES", "app"),
    ("FIREBASE_CONFIG", "app"),
)


@dataclass(frozen=True)
class Detected:
    """The environment and how it was found, or ``refuse`` saying why there is none."""

    env: EnvName | None = None
    how: str = ""
    refuse: str | None = None


@dataclass(frozen=True)
class Decision:
    """``kind`` is run, read, queue, no-op or refuse."""

    kind: str
    env: EnvName | None = None
    how: str = ""
    to: EnvName | None = None
    reason: str = ""
    message: str = ""


def _truthy(value: str | None) -> bool:
    return value not in (None, "", "0", "false")


def _short(host: str) -> str:
    return host.lower().split(".")[0]


def _resolve(given: EnvName, how: str, config: Mapping[str, Any] | None) -> Detected:
    if config is None:
        return Detected(env=given, how=how)
    declared = [d.env for d in declared_environments(dict(config)) if d.env.cls == given.cls]
    exact = next((e for e in declared if e.key == given.key), None)
    if exact is not None:
        return Detected(env=exact, how=how)
    if given.name is not None or not declared:
        return Detected(refuse=f"{given.key} ({how}) is not in vibes.json environments")
    if len(declared) > 1:
        names = ", ".join(e.key for e in declared)
        return Detected(refuse=f"{given.key} ({how}) is ambiguous: name one of {names} with --env")
    return Detected(env=declared[0], how=how)


def _by_host(config: Mapping[str, Any] | None, host: str) -> EnvName | None:
    if config is None:
        return None
    for d in declared_environments(dict(config)):
        names = [d.entry.get("host"), *d.entry.get("hosts", [])]
        if any(isinstance(n, str) and _short(n) == _short(host) for n in names):
            return d.env
    return None


def detect_env(
    env: str | None = None,
    config: Mapping[str, Any] | None = None,
    environ: Mapping[str, str] | None = None,
    hostname: str | None = None,
) -> Detected:
    """``--env``, then ``VIBES_ENV``, then a runtime signal, then a declared host; else local,
    but only when vibes.json's local lists no ``hosts``. Never guesses between two instances."""
    environ = os.environ if environ is None else environ
    host = socket.gethostname() if hostname is None else hostname
    asked = env if env is not None else (environ.get("VIBES_ENV") or None)
    if asked is not None:
        how = "--env" if env is not None else "VIBES_ENV"
        parsed = parse_env_name(asked)
        if parsed is None:
            return Detected(refuse=f"{how} {asked} is not <class> or <class>:<name>")
        return _resolve(parsed, how, config)
    for var, cls in SIGNALS:
        if _truthy(environ.get(var)):
            signalled = _resolve(EnvName(cls=cls, key=cls), f"${var}", config)
            named = _by_host(config, host) if signalled.refuse else None
            if named is not None and named.cls == cls:
                return Detected(env=named, how=f"${var} on {host}")
            return signalled
    matched = _by_host(config, host)
    if matched is not None:
        return Detected(env=matched, how=f"host {host}")
    local = [d for d in declared_environments(dict(config or {})) if d.env.cls == "local"]
    if any(d.entry.get("hosts") for d in local):
        return Detected(refuse=f"{host} is not a declared host and no --env was given")
    return _resolve(EnvName(cls="local", key="local"), "no signal: local", config)


def decide(command: str, plan: Mapping[str, str], **options: Any) -> Decision:
    """What ``command`` does here; ``options`` are detect_env's. Missing entries refuse."""
    found = detect_env(**options)
    if found.env is None:
        return Decision(kind="refuse", message=f"{command}: {found.refuse}")
    env, how = found.env, found.how

    def refuse(why: str) -> Decision:
        return Decision(kind="refuse", env=env, how=how, message=f"{command}: {why}")

    action = plan.get(env.key, plan.get(env.cls))
    if action is None:
        return refuse(f"declares nothing for {env.key} ({how}); give it {FORMS}")
    if action in ("run", "read"):
        return Decision(kind=action, env=env, how=how)
    if action.startswith("queue:"):
        to = parse_env_name(action.removeprefix("queue:"))
        if to is None:
            return refuse(f"{action}: {action.removeprefix('queue:')} is not an environment class")
        if to.cls == env.cls:
            return refuse(f"{action} queues {env.key} to itself")
        return Decision(kind="queue", env=env, how=how, to=to)
    noop = re.match(r"^no-op:\s*(\S.*)$", action)
    if noop:
        return Decision(kind="no-op", env=env, how=how, reason=noop.group(1).strip())
    return refuse(f'"{action}" for {env.key} is not {FORMS}')


def guard(
    command: str,
    plan: Mapping[str, str],
    log: Callable[[str], None] | None = None,
    **options: Any,
) -> tuple[Decision, int | None]:
    """The decision and the exit code to stop with: 0 no-op, 1 refusal, None to go on.
    A no-op or a refusal says why on stderr."""

    def to_stderr(line: str) -> None:
        print(line, file=sys.stderr)

    say = log or to_stderr
    decision = decide(command, plan, **options)
    if decision.kind == "no-op" and decision.env is not None:
        say(f"{command}: no-op in {decision.env.key} ({decision.how}): {decision.reason}")
        return decision, 0
    if decision.kind == "refuse":
        say(f"{decision.message}. Refusing (vibes-config, explicit no-op).")
        return decision, 1
    return decision, None
