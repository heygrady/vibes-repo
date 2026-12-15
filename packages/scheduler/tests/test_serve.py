"""Server jobs (serve.py, docs/spec.md "Server jobs"): the `serve` field's rules, the wrapper's
script per mode (asserted on its text: no process runs), what the launcher stages for a server,
and the clean stop."""

from __future__ import annotations

import pytest
from vibes_scheduler import serve, spec
from vibes_scheduler.host import stage_files

from .conftest import FakeRemote

SERVE = {"health_url": "http://127.0.0.1:$PORT/health", "probe": "echo probed > probed.txt"}


@pytest.mark.parametrize(
    ("value", "wanted"),
    [
        (SERVE, None),
        ({**SERVE, "ready_minutes": 5}, None),
        ("http://x", "must be an object"),
        ({"probe": "true"}, "serve.health_url"),
        ({**SERVE, "probe": " "}, "serve.probe"),
        ({**SERVE, "health_url": 'http://"x"'}, "double quote"),
        ({**SERVE, "ready_minutes": 0}, "ready_minutes"),
        ({**SERVE, "port": 8080}, "unknown fields: port"),
    ],
)
def test_the_serve_field_is_checked(value: object, wanted: str | None) -> None:
    found = serve.problem({"serve": value})
    assert (found is None) if wanted is None else (wanted in (found or ""))


def test_a_server_smoke_needs_no_smoke_mode() -> None:
    job = {"name": "s", "serve": SERVE}
    assert spec.apply_mode(job, "smoke")["name"] == "s-smoke"
    with pytest.raises(ValueError, match="modes.smoke"):
        spec.apply_mode({"name": "s"}, "smoke")


def test_a_smoke_waits_for_health_then_probes_and_stops() -> None:
    text = serve.wrapper({"serve": {**SERVE, "probe": "curl -sf $URL"}}, "smoke")
    health = text.index('curl -sf -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/health"')
    probe = text.index("bash -c 'curl -sf $URL'")
    assert health < text.index("touch " + serve.HEALTHY_FILE) < probe
    assert text.index("stop_server\nexit $rc", probe)  # the probe's code is the run's
    assert serve.STOP_FILE not in text.split("touch " + serve.HEALTHY_FILE)[1]


@pytest.mark.parametrize("mode", ["burnin", "full"])
def test_a_served_run_ends_cleanly_on_stop_and_fails_if_the_server_quits(mode: str) -> None:
    text = serve.wrapper({"serve": SERVE}, mode)
    loop = text.split("touch " + serve.HEALTHY_FILE)[1]
    assert f"if [ -e {serve.STOP_FILE} ]; then" in loop and "stop_server\n    exit 0" in loop
    assert '[ "$rc" = 0 ] && exit 1' in loop  # a server that exits on its own is a failure
    assert "echo probed" not in text


def test_the_wrapper_waits_ready_minutes_and_stops_a_server_on_a_signal() -> None:
    text = serve.wrapper({"serve": {**SERVE, "ready_minutes": 2}}, "full")
    assert "for _ in $(seq 24); do" in text  # 2 minutes of 5-second checks
    trap = "trap 'echo \"[serve] signalled: stopping the server\"; stop_server; exit 143' TERM INT"
    assert trap in text
    assert text.index(f"rm -f {serve.STOP_FILE}") < text.index(f"bash {serve.SERVER_SCRIPT} &")


class KeepingRemote(FakeRemote):
    """A fake host that keeps what is sent to it: {command: bytes}."""

    def __init__(self) -> None:
        super().__init__()
        self.sent: dict[str, bytes] = {}

    def send(self, command: str, data: bytes) -> None:
        super().send(command, data)
        self.sent[command] = data


def test_a_server_stages_its_script_under_the_wrapper_and_its_bound_ends_it_cleanly(world) -> None:  # type: ignore[no-untyped-def]
    remote = KeepingRemote()
    remote.reply("-exec perl")  # localizing the uploaded scripts
    c = world.ctx(world.job(serve=SERVE), remote=remote)
    stage_files(c, {"container": False, "build": None, "cpus": 1}, 1.0)
    staged = {cmd.split("/")[-1]: data.decode() for cmd, data in remote.sent.items()}
    assert staged["run.sh"] == serve.wrapper(c.job, "full")
    assert "/out/part-1" in staged[serve.SERVER_SCRIPT]  # the job's own run script
    assert "a clean finish" in staged["driver.sh"]  # the bound ends a full server run cleanly


def test_stop_waits_for_the_clean_end(world) -> None:  # type: ignore[no-untyped-def]
    remote = FakeRemote().reply("touch").reply("test -e", 0)
    c = world.ctx(world.job(serve=SERVE), remote=remote)
    assert serve.stop_cleanly(c, wait_seconds=1)
    assert any(serve.STOP_FILE in call for call in remote.calls)
    never = FakeRemote().reply("touch").reply("test -e", 1)
    late = world.ctx(world.job(serve=SERVE), remote=never)
    assert not serve.stop_cleanly(late, wait_seconds=0.01)
