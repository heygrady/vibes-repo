"""Design goal: before a long full run the trust ladder says what is known about the job's speed and
points to the dust-off when nobody has looked or the loop starves; short jobs are left alone; it is
a notice only (docs/spec.md, the speed profile)."""

from __future__ import annotations

import json
from typing import Any

from vibes_scheduler import speed, trust

FED = "412 rows/s, 45,000 of 913,319 rows in 109 s; gpu 91%, waiting 6%; batch_tokens=32768"
STARVED = "95 rows/s, 10,000 of 913,319 rows in 105 s; waiting 61%, gpu 36%; batch=64"


def _run(mode: str, profile: str | None, minutes: int | None = None) -> dict[str, Any]:
    report = "status: green, samples=9" + (f"\nprofile: {profile}" if profile else "")
    run = {"run": f"j-{mode}", "slurm_job": "7", "mode": mode, "exit": 0, "report": report}
    if minutes is None:
        return run
    end = f"2026-12-22T{8 + minutes // 60:02}:{minutes % 60:02}:00-0800"
    return {**run, "submitted": "2026-12-22T08:00:00-0800", "finished": end}


def test_an_unprofiled_long_or_unknown_job_is_pointed_to_the_dust_off() -> None:
    for runs in ([_run("smoke", None)], [_run("full", None, minutes=190)]):
        said = speed.notice(runs)
        assert said and "no speed profile" in said and "job-dust-off" in said


def test_a_short_job_is_left_alone() -> None:
    assert speed.notice([_run("full", None, minutes=6)]) is None
    assert speed.notice([_run("full", STARVED, minutes=6)]) is None


def test_a_starved_loop_is_named_and_a_fed_one_only_reported() -> None:
    starved = speed.notice([_run("burnin", STARVED)])
    assert starved and "waiting for the next batch (about 2.7 h)" in starved
    assert "job-dust-off" in starved
    fed = speed.notice([_run("smoke", STARVED), _run("burnin", FED)])  # the newest counts
    assert fed and "job-dust-off" not in fed and "412 rows/s" in fed


def test_a_smokes_sample_does_not_make_a_job_short() -> None:
    small = "95 rows/s, 900 of 900 rows in 9 s; waiting 61%, gpu 36%"
    assert "job-dust-off" in (speed.notice([_run("smoke", small)]) or "")


def test_trust_prints_each_runs_profile(tmp_path) -> None:
    record = {"version": 1, "keys": {"k": {"spec": "j.json", "runs": [_run("burnin", FED)]}}}
    (tmp_path / "job-trust.json").write_text(json.dumps(record))
    assert f"profile: {FED}" in trust.describe(tmp_path, "k", "j.json")
