"""Design goal: `trust rejudge` re-runs the local job doctor over a recorded run's pulled
telemetry (with `--steps` marks for an older run), inserts the new verdict beside the old entry
(kept, marked superseded), and the key's level follows the normal rules from it. A stub host-core
stands in for the doctor: no host, no real telemetry."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_scheduler import cli, trust


def _doctor(argv: list[str], **_: object) -> tuple[int, str]:
    """The stub host-core: red judged as one workload, green with step marks; a burn-in's
    envelope when asked."""
    if argv[1:] == ["--version"]:
        return 0, "host-core 9.9.9\n"
    if "--envelope-out" in argv:
        Path(argv[argv.index("--envelope-out") + 1]).write_text('{"ram_gib": 4}')
    if "--steps" in argv:
        return 0, "status: green (samples=3, steps=2)\n"
    return 1, "status: red (samples=3)\n[red] memory_creep: grew\n"


def _setup(world, mode: str = "burnin") -> tuple[Path, Path, str]:  # type: ignore[no-untyped-def]
    job = world.job(modes={"smoke": {"env": {"S": "1"}}})
    doctor = world.bin / "host-core"  # never run: the fake runner answers for it
    doctor.write_text("")
    doctor.chmod(0o755)
    key = trust.key_for(world.repo_root, job, {})
    suffix = "" if mode == "full" else f"-{mode}"
    tdir = world.repo_root / ".local/work/gpu-host" / f"t1{suffix}" / "telemetry"
    tdir.mkdir(parents=True)
    (tdir / "telemetry.jsonl").write_text("{}\n")
    runs = [
        {"run": "t1-smoke", "slurm_job": "6", "mode": "smoke", "exit": 0, "verdict": "green"},
        {"run": f"t1{suffix}", "slurm_job": "7", "mode": mode, "exit": 0, "verdict": "red",
         "report": "status: red (samples=3)", "host": "box"},
    ]  # fmt: skip
    with trust.editing(world.repo().state) as data:
        data["keys"][key] = {"spec": "jobs/t1.json", "runs": runs}
    return job, doctor, key


@pytest.fixture
def doctor_calls(runner) -> list[list[str]]:  # type: ignore[no-untyped-def]
    return runner(_doctor).calls


def _rejudge(world, job: Path, doctor: Path, *extra: str) -> int:  # type: ignore[no-untyped-def]
    args = ["--repo", str(world.repo_root), "trust", "rejudge", str(job), "--run", "7"]
    return cli.main([*args, "--host-core", str(doctor), *extra])


def test_a_rejudged_burnin_with_marks_goes_green_beside_the_old_entry(  # type: ignore[no-untyped-def]
    world, capsys, doctor_calls
) -> None:
    job, doctor, key = _setup(world)
    steps = world.repo_root / "steps.jsonl"
    steps.write_text("{}\n")
    assert _rejudge(world, job, doctor, "--steps", str(steps)) == 0
    out = capsys.readouterr().out
    assert "status: green" in out and "red -> green (host-core 9.9.9)" in out
    assert f"key {key} is provisional" in out
    old, new = trust.key_runs(world.repo().state, key)[1:]
    assert old["verdict"] == "red" and old["rejudged_by"] == new["rejudged_at"]
    assert new["rejudged"] is True and new["verdict"] == "green"
    assert new["doctor"] == "host-core 9.9.9"
    assert new["previous"] == {"verdict": "red", "report": "status: red (samples=3)"}
    assert new["steps"] == str(steps)
    kept = world.repo().state / new["envelope"]
    assert json.loads(kept.read_text()) == {"ram_gib": 4}
    text = trust.describe(world.repo().state, key, "t1.json")
    assert "superseded by its re-judge" in text and "was red" in text


def test_the_doctor_still_decides_without_marks(world, capsys, doctor_calls) -> None:  # type: ignore[no-untyped-def]
    job, doctor, key = _setup(world)
    assert _rejudge(world, job, doctor) == 0
    assert "red -> red" in capsys.readouterr().out
    assert trust.level_of(trust.load(world.repo().state)["keys"][key]).level == "untrusted"
    (judged, _version) = doctor_calls
    assert "--steps" not in judged and "--envelope-out" in judged


def test_a_full_run_is_rejudged_against_the_envelope_before_it(world, doctor_calls) -> None:  # type: ignore[no-untyped-def]
    job, doctor, key = _setup(world, mode="full")
    state = world.repo().state
    (state / "envelopes").mkdir(parents=True)
    (state / "envelopes" / "e.json").write_text("{}")
    with trust.editing(state) as data:
        burnin = {"run": "t1-burnin", "slurm_job": "5", "mode": "burnin", "exit": 0,
                  "verdict": "green", "envelope": "envelopes/e.json"}  # fmt: skip
        data["keys"][key]["runs"].insert(1, burnin)
    assert _rejudge(world, job, doctor) == 0
    judged = doctor_calls[0]
    assert judged[judged.index("--baseline") + 1] == str(state / "envelopes" / "e.json")
    assert "--envelope-out" not in judged


def test_rejudge_refuses_what_it_cannot_judge(world, capsys, doctor_calls) -> None:  # type: ignore[no-untyped-def]
    job, doctor, _ = _setup(world)
    base = ["--repo", str(world.repo_root), "trust", "rejudge", str(job)]
    with pytest.raises(SystemExit):
        cli.main([*base, "--run", "99", "--host-core", str(doctor)])
    assert "no recorded run '99'" in capsys.readouterr().err
    with pytest.raises(SystemExit):
        cli.main([*base, "--run", "7", "--telemetry", str(world.repo_root / "nowhere")])
    with pytest.raises(SystemExit):  # --run belongs to rejudge, and rejudge needs it
        cli.main(["--repo", str(world.repo_root), "trust", str(job), "--run", "7"])
    with pytest.raises(SystemExit):
        cli.main(base)
