"""The explicit no-op helper: detection order, the four actions, and refusals (docs/no-op.md)."""

from __future__ import annotations

import re
from typing import Any

from vibes_config import Detected, decide, detect_env, guard

CONFIG: dict[str, Any] = {
    "environments": {
        "local": {},
        "worker:5090": {"host": "gpu-box.tail1234.ts.net"},
        "cloud": {"provider": "runpod"},
        "ci": {},
    }
}
PLAN = {
    "local": "run",
    "worker": "run",
    "cloud": "queue:worker:5090",
    "ci": "no-op: needs the GPU",
}


def opts(
    env: str | None = None,
    environ: dict[str, str] | None = None,
    hostname: str = "macbook",
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """detect_env's options for a quiet Mac with CONFIG, overridden."""
    return {"env": env, "environ": environ or {}, "hostname": hostname, "config": config or CONFIG}


def detect(**overrides: Any) -> Detected:
    o = opts(**overrides)
    return detect_env(o["env"], o["config"], o["environ"], o["hostname"])


def test_env_flag_wins_and_resolves_the_one_instance() -> None:
    found = detect(env="worker", environ={"CI": "true"})
    assert found.env is not None and found.env.key == "worker:5090" and found.how == "--env"


def test_vibes_env_then_signals_then_host_then_local() -> None:
    assert detect(environ={"VIBES_ENV": "ci"}).how == "VIBES_ENV"
    slurm = detect(environ={"SLURM_JOB_ID": "7"})
    assert slurm.env is not None and slurm.env.key == "worker:5090"
    assert detect(hostname="GPU-BOX").how == "host GPU-BOX"
    local = detect(environ={"CI": "false"})
    assert local.env is not None and local.env.key == "local"


def test_refuses_undeclared_ambiguous_and_unknown_hosts() -> None:
    assert detect(env="app").refuse
    two = {"environments": {**CONFIG["environments"], "worker:lab": {"host": "lab"}}}
    ambiguous = detect(config=two, env="worker").refuse or ""
    assert "ambiguous" in ambiguous
    strict = {"environments": {**CONFIG["environments"], "local": {"hosts": ["macbook"]}}}
    assert detect(config=strict, hostname="stranger").refuse


def test_decide_runs_queues_and_no_ops_as_declared() -> None:
    assert decide("train", PLAN, **opts()).kind == "run"
    queued = decide("train", PLAN, **opts(env="cloud"))
    assert queued.kind == "queue" and queued.to is not None and queued.to.name == "5090"
    noop = decide("train", PLAN, **opts(env="ci"))
    assert noop.kind == "no-op" and noop.reason == "needs the GPU"


def test_missing_or_bad_entries_refuse() -> None:
    assert re.search(
        r"declares nothing for ci", decide("x", {"local": "run"}, **opts(env="ci")).message
    )
    for bad in ("skip", "no-op:", "queue:local", "queue:moon"):
        assert decide("x", {"local": bad}, **opts()).kind == "refuse"


def test_guard_logs_and_gives_exit_codes() -> None:
    lines: list[str] = []
    assert guard("train", PLAN, log=lines.append, **opts(env="ci"))[1] == 0
    assert guard("train", {}, log=lines.append, **opts())[1] == 1
    assert guard("train", PLAN, log=lines.append, **opts())[1] is None
    assert lines[0] == "train: no-op in ci (--env): needs the GPU"
    assert lines[1].endswith("Refusing (vibes-config, explicit no-op).")


OFF: dict[str, Any] = {
    "environments": {
        "local": {},
        "worker:5090": {"host": "gpu-box", "lease": True},
        "cloud": {"provider": "runpod", "disabled": "the worker covers it"},
    }
}


def test_disabled_refuses_with_its_reason_and_lease_gives_a_notice() -> None:
    found = decide("train", {"cloud": "run"}, **opts(env="cloud", config=OFF))
    assert found.kind == "refuse"
    assert found.message == "train: cloud is disabled in vibes.json: the worker covers it"
    assert decide("train", {"local": "queue:cloud"}, **opts(config=OFF)).kind == "refuse"
    assert decide("train", {"cloud": "no-op: off"}, **opts(env="cloud", config=OFF)).kind == "no-op"
    lines: list[str] = []
    decision, code = guard("train", {"local": "queue:worker"}, log=lines.append, **opts(config=OFF))
    assert code is None and decision.kind == "queue"
    assert lines == ["train: note: worker:5090 is on lease and may go away (vibes.json lease)"]
