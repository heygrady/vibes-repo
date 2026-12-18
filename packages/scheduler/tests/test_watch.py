"""Design goal: every run is sampled by default and judged at pull, without ever failing a job for
missing telemetry: the driver wraps `run.sh` (or the container) in `host-core sample` from the
host entry's `host_core`, says in one line when it cannot, honours `telemetry: false` (with a
reason) and `"self"`; `pull` runs job-doctor on the host and prints its verdict; the plan step
keeps its stdout and ends the job ok on the sentinel."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import commands, spec
from vibes_scheduler.driver import driver
from vibes_scheduler.watch import (
    PLAN_SENTINEL,
    Watch,
    doctor_command,
    judge,
    plan_skipped,
    status_snippet,
    watch_for,
)

from .conftest import FakeRemote

HC = "/opt/host-core/bin/host-core"
OUT = "/r/runs/n/out"


def sampled(**over: Any) -> Watch:
    return replace(Watch(telemetry_dir=f"{OUT}/telemetry", host_core=HC), **over)


def test_the_run_is_sampled_outside_its_time_bound_into_the_outputs() -> None:
    text = driver("/r/runs/n", "/r", [], 1, None, watch=sampled())
    assert f"sample=({HC} sample --out {OUT}/telemetry --)" in text
    assert f"command -v {HC} >/dev/null" in text and "running unsampled" in text
    assert '"${sample[@]}" timeout --kill-after=5m 3600s bash run.sh' in text
    assert "HOST_CORE_PROGRESS" not in text  # host-core sets it for the host venv run


def test_a_container_is_sampled_on_the_host_side_and_gets_the_progress_file() -> None:
    text = driver("/r/runs/n", "/r", [], 1, "img:1", watch=sampled())
    assert '"${sample[@]}" timeout --kill-after=5m 3600s podman run' in text
    assert "-e HOST_CORE_PROGRESS " in text


@pytest.mark.parametrize(
    ("watch", "line"),
    [
        (sampled(host_core=None), "the host entry names no host_core; running unsampled"),
        (sampled(telemetry="off", reason="a 2-minute probe"), "off (declared): a 2-minute probe"),
        (sampled(telemetry="self"), "the run script samples itself"),
    ],
)
def test_an_unsampled_run_says_why_in_one_driver_line(watch: Watch, line: str) -> None:
    text = driver("/r/runs/n", "/r", [], 1, None, watch=watch)
    assert line in text and "sample=()" in text and " sample --out" not in text


def test_without_a_watch_the_driver_is_unchanged_but_still_valid() -> None:
    text = driver("/r/runs/n", "/r", [], 1, None)
    assert "telemetry" not in text and "plan" not in text and "sample=()" in text


def test_the_plan_step_runs_before_run_sh_and_its_sentinel_skips_it() -> None:
    w = sampled(plan="python plan.py", plan_dir=f"{OUT}/plan")
    text = driver("/r/runs/n", "/r", [], 1, None, watch=w)
    assert "bash -c 'python plan.py' > /r/runs/n/out/plan/plan.txt" in text
    assert f"grep -qxF '{PLAN_SENTINEL}'" in text
    assert text.index("plan.py") < text.index("bash run.sh")
    assert 'if [ $rc = 0 ] && [ -z "$skip" ]; then' in text
    boxed = driver("/r/runs/n", "/r", [], 1, "img:1", watch=w)
    assert "plan.py" in boxed and '[ -z "$skip" ] || exit 0' in boxed


def test_watch_for_reads_the_spec_and_puts_its_folders_in_the_outputs() -> None:
    w = watch_for({"outputs_dir": OUT, "plan_command": "p"}, "/r/runs/n", HC)
    assert (w.telemetry, w.telemetry_dir, w.plan_dir, w.plan) == (
        "sample",
        f"{OUT}/telemetry",
        f"{OUT}/plan",
        "p",
    )
    bare = watch_for({"telemetry": False, "telemetry_reason": "probe"}, "/r/runs/n", "")
    assert bare.telemetry_dir == "/r/runs/n/telemetry" and bare.host_core is None


def test_telemetry_and_plan_command_are_validated() -> None:
    assert spec.telemetry_mode({}) == "sample" and spec.telemetry_problem({}) is None
    assert spec.telemetry_problem({"telemetry": "self"}) is None
    assert "telemetry_reason" in (spec.telemetry_problem({"telemetry": False}) or "")
    assert spec.telemetry_problem({"telemetry": False, "telemetry_reason": "a probe"}) is None
    assert "not one of" in (spec.telemetry_problem({"telemetry": "yes"}) or "")
    assert spec.plan_command_problem({}) is None
    assert spec.plan_command_problem({"plan_command": "python plan.py"}) is None
    assert spec.plan_command_problem({"plan_command": " "})


def sh_from(host: FakeRemote):  # type: ignore[no-untyped-def]
    return lambda command, timeout=60: host.run(command, timeout)


@pytest.mark.parametrize(
    ("reply", "verdict", "said"),
    [
        ((0, "@@0\nstatus: green (samples=4)\n"), "status: green (samples=4)", "job-doctor: st"),
        (
            (0, "@@1\nstatus: red (samples=9)\n[red] swap_thrash: x\n  recovery: y\n"),
            "status: red (samples=9)\n[red] swap_thrash: x\n  recovery: y",
            "[red] swap_thrash: x",
        ),
        ((0, "@@none\n"), None, "no telemetry at"),
        ((0, "@@nohc\n"), None, "host-core not found"),
        ((0, "@@2\nhost-core: no rows\n"), None, "job-doctor failed (2)"),
        ((255, ""), None, "could not be read"),
    ],
)
def test_judge_prints_the_verdict_and_never_fails(reply, verdict, said, capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("job-doctor", *reply)
    assert judge(sh_from(host), {"outputs_dir": OUT}, "/r/runs/n", HC) == verdict
    assert said in capsys.readouterr().out
    assert f"{OUT}/telemetry/job-doctor.txt" in host.calls[0]


def test_judge_without_host_core_or_with_telemetry_off_asks_the_host_nothing(capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote()
    assert judge(sh_from(host), {"outputs_dir": OUT}, "/r", None) is None
    assert judge(sh_from(host), {"telemetry": False, "telemetry_reason": "z"}, "/r", HC) is None
    assert host.calls == []
    out = capsys.readouterr().out
    assert "names no host_core" in out and "telemetry off (declared): z" in out


def test_doctor_command_checks_the_file_then_the_executable() -> None:
    cmd = doctor_command(HC, f"{OUT}/telemetry")
    assert cmd.index("@@none") < cmd.index("@@nohc") < cmd.index(f"{HC} job-doctor")


def test_pull_judges_the_telemetry_on_the_host_before_it_syncs(world, capsys) -> None:  # type: ignore[no-untyped-def]
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["host_core"] = HC
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    host = FakeRemote().reply("/DONE 2>", 0, "0\n").reply("for d in */", 0, "")
    host.reply("-maxdepth 1", 0, "").reply("job-doctor", 0, "@@0\nstatus: green (samples=3)\n")
    c = world.ctx(world.job(), remote=host)
    commands.pull(c)
    doctor = next(i for i, cmd in enumerate(host.calls) if "job-doctor" in cmd)
    sync = next(i for i, cmd in enumerate(host.calls) if "for d in */" in cmd)
    assert doctor < sync  # the report is written before the telemetry folder is pulled
    assert f"{c.remote}/out/telemetry/telemetry.jsonl" in host.calls[doctor]
    assert "job-doctor: status: green (samples=3)" in capsys.readouterr().out


def test_status_names_the_verdict_or_no_telemetry() -> None:
    assert f"{HC} job-doctor" in status_snippet(HC) and "no telemetry" in status_snippet(HC)
    assert "not judged (no host_core)" in status_snippet(None)


def test_a_plan_that_ran_nothing_counts_as_results(tmp_path: Path) -> None:
    plan = tmp_path / "plan.txt"
    assert not plan_skipped(plan)
    plan.write_text(f"reuse: all 12 steps\n{PLAN_SENTINEL}\n")
    assert plan_skipped(plan)
