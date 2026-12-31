"""Design goal: a job spec earns a full run by the proving ladder (job-health policy): `--mode`
merges the spec's `modes` over it as its own run; trust is kept per spec digest (or its
`code_version`) in the state folder; a full run of an untrusted key is refused unless the ladder
is skipped with a reason; a burn-in keeps its envelope and a full run is judged against it; a
sustained finding demotes; an unjudged smoke or burn-in counts green with a warning, an unjudged
full run never makes a key trusted. No host: FakeRemote."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import advice, cli, spec, spec_doctor, status, trust, trustkey
from vibes_scheduler.watch import doctor_command, status_snippet

from .conftest import FakeRemote

SMOKE = {"smoke": {"env": {"SAMPLE": "0.05"}, "max_hours": 0.1}}


def test_a_mode_merges_over_the_spec_as_its_own_run() -> None:
    job = {"name": "j", "download_to": ".local/j", "env": {"A": "1", "SAMPLE": "1"}, "modes": SMOKE}
    smoke = spec.apply_mode(job, "smoke")
    assert smoke["name"] == "j-smoke" and smoke["download_to"] == ".local/j-smoke"
    assert smoke["env"] == {"A": "1", "SAMPLE": "0.05"} and smoke["max_hours"] == 0.1
    assert "modes" not in smoke
    burnin = spec.apply_mode(job, "burnin")
    assert burnin["name"] == "j-burnin" and burnin["max_hours"] == spec.BURNIN_HOURS
    full = spec.apply_mode(job, "full")
    assert full["name"] == "j" and full["env"] == job["env"] and "max_hours" not in full


@pytest.mark.parametrize(
    ("job", "mode", "said"),
    [
        ({"name": "j"}, "smoke", "needs `modes.smoke`"),
        ({"name": "j", "modes": {"smoke": {"name": "x"}}}, "smoke", "may not set name"),
        ({"name": "j", "modes": {"canary": {}}}, "full", "`modes` must map"),
        ({"name": "j"}, "soak", "not one of"),
    ],
)
def test_a_mode_the_spec_cannot_honour_is_refused(
    job: dict[str, Any], mode: str, said: str
) -> None:
    with pytest.raises(ValueError, match=said):
        spec.apply_mode(job, mode)


def test_the_key_covers_what_shapes_resources_not_file_edits(world) -> None:  # type: ignore[no-untyped-def]
    run_sh = world.repo_root / "jobs" / "run.sh"
    plain = world.job()
    key = trust.key_for(world.repo_root, plain, {})
    run_sh.write_text(run_sh.read_text() + "# a routine edit\n")
    assert trust.key_for(world.repo_root, plain, {}) == key  # scripts keep the key
    keeps = [
        {"env": {"LABEL": "x"}},
        {"download_to": "elsewhere"},
        {"max_hours": 9},
        {"about": "p"},
    ]
    for over in keeps:
        assert trust.key_for(world.repo_root, world.job(**over), {}) == key, over
    shapes = [
        {"env": {"BATCH_SIZE": "64"}},
        {"env": {"MODEL": "big"}},
        {"env": {"CUSTOM": "9"}, "trust_env": ["CUSTOM"]},
        {"host": {"gpus": 2}},
        {"plan": {"memory_gib": 40}},
        {"assets": {"d": "v2"}},
        {"steps": [{"name": "train", "kind": "gpu"}]},
        {"modes": {"smoke": {"env": {"SAMPLE_FRACTION": "0.1"}}}},
        {"code_version": "v4"},
    ]
    seen = {key}
    for over in shapes:
        other = trust.key_for(world.repo_root, world.job(**over), {})
        assert other not in seen, over
        seen.add(other)
    pinned = trust.key_for(world.repo_root, world.job(code_version="v3"), {})
    run_sh.write_text(run_sh.read_text() + "# another\n")
    assert trust.key_for(world.repo_root, world.job(code_version="v3"), {}) == pinned


def entry(mode: str, exit_code: int | None = 0, verdict: str | None = "green", **kw: Any) -> dict:
    return {"run": f"j-{mode}", "slurm_job": "1", "mode": mode, "exit": exit_code,
            "verdict": verdict, **kw}  # fmt: skip


PROVEN = [entry("smoke"), entry("burnin")]


@pytest.mark.parametrize(
    ("runs", "level"),
    [
        ([], "untrusted"),
        ([entry("smoke")], "untrusted"),
        ([entry("smoke"), entry("burnin")], "provisional"),
        ([entry("smoke", verdict="unjudged"), entry("burnin", verdict="unjudged")], "provisional"),
        ([entry("smoke"), entry("burnin", exit_code=1)], "untrusted"),
        ([entry("smoke"), entry("burnin"), entry("full")], "trusted"),
        ([entry("smoke"), entry("burnin"), entry("full", verdict="unjudged")], "provisional"),
        ([entry("smoke"), entry("burnin"), entry("full", exit_code=None)], "provisional"),
        ([entry("full"), entry("smoke"), entry("burnin")], "provisional"),  # skipped-ladder full
        ([*PROVEN, entry("full"), entry("full", verdict="red")], "provisional"),  # a danger
        ([*PROVEN, entry("full"), entry("full", verdict="yellow")], "trusted"),  # drift: a warning
        ([entry("smoke"), entry("burnin", verdict="yellow")], "provisional"),
        ([entry("smoke"), entry("burnin", verdict="red")], "untrusted"),
        ([*PROVEN, entry("full", exit_code=1, verdict="green")], "provisional"),
    ],
)
def test_the_level_follows_the_ladder(runs: list[dict], level: str) -> None:
    assert trust.standing(runs).level == level


def test_the_baseline_is_the_latest_green_burnins_envelope() -> None:
    runs = [entry("smoke"), entry("burnin", envelope="envelopes/a.json")]
    assert trust.standing(runs).envelope == "envelopes/a.json"
    runs.append(entry("full", verdict="yellow"))  # drift is a warning: the baseline stays
    assert trust.standing(runs).envelope == "envelopes/a.json"


def test_an_untrusted_full_run_is_refused_unless_the_ladder_is_skipped(world, capsys) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job(), remote=FakeRemote())
    with pytest.raises(SystemExit):
        trust.gate(c, None)
    err = capsys.readouterr().err
    assert "untrusted" in err and "--mode smoke" in err and "--skip-ladder" in err
    trust.gate(c, "owner 2026-12-11: rerun of a proven job after a typo fix")
    assert "the ladder skipped: owner" in capsys.readouterr().out
    smoke = world.ctx(world.job(modes=SMOKE), remote=FakeRemote(), mode="smoke")
    trust.gate(smoke, None)  # a smoke run is never gated
    assert smoke.name == "t1-smoke"


def test_a_provisional_full_run_is_judged_against_its_burnin_envelope(world) -> None:  # type: ignore[no-untyped-def]
    c = world.ctx(world.job(), remote=FakeRemote())
    state = c.repo.state
    (state / "envelopes").mkdir(parents=True)
    (state / "envelopes" / "e.json").write_text('{"ram_gib": 3}')
    with trust.editing(state) as data:
        data["keys"][c.trust_key] = {
            "runs": [entry("smoke"), entry("burnin", envelope="envelopes/e.json")]
        }
    trust.gate(c, None)
    assert c.baseline == state / "envelopes" / "e.json"


def test_doctor_command_passes_the_baseline_and_keeps_a_burnins_envelope() -> None:
    full = doctor_command("hc", "/r/out/telemetry", "/r")
    assert "[ -s /r/BASELINE.json ] && b=/r/BASELINE.json" in full
    assert '${b:+--baseline "$b"}' in full and "--envelope-out" not in full
    burnin = doctor_command("hc", "/r/out/telemetry", "/r", envelope=True)
    assert "--envelope-out /r/out/telemetry/envelope.json" in burnin
    assert "BASELINE.json" in status_snippet("hc") and "MODE" in status_snippet("hc")


def finish(c, code: int, verdict: str | None) -> dict:  # type: ignore[no-untyped-def]
    c.sess.data["slurm_job"] = "9"
    trust.submitted(c, None)
    trust.finished(c, code, verdict)
    return trust.key_runs(c.repo.state, c.trust_key)[-1]


def test_a_green_burnin_keeps_its_envelope_locally(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("envelope.json", 0, '{"ram_gib": 2.5, "samples": 9}')
    c = world.ctx(world.job(), remote=host, mode="burnin")
    got = finish(c, 0, "status: green (samples=9)")
    assert got["verdict"] == "green" and got["exit"] == 0 and got["mode"] == "burnin"
    assert json.loads((c.repo.state / got["envelope"]).read_text())["ram_gib"] == 2.5
    assert f"{c.remote}/out/telemetry/envelope.json" in host.calls[0]
    assert "key" in capsys.readouterr().out
    assert len(trust.key_runs(c.repo.state, c.trust_key)) == 1  # one entry per run, updated


def test_unjudged_runs_say_so_and_skip_ladder_is_recorded(world, capsys) -> None:  # type: ignore[no-untyped-def]
    smoke = world.ctx(world.job(modes=SMOKE), remote=FakeRemote(), mode="smoke")
    assert finish(smoke, 0, None)["verdict"] == "unjudged"
    assert "counted green unjudged" in capsys.readouterr().out
    full = world.ctx(world.job(modes=SMOKE), remote=FakeRemote())
    full.sess.data["slurm_job"] = "10"
    trust.submitted(full, "owner: one-off")
    trust.finished(full, 0, None)
    assert "does not make" in capsys.readouterr().out
    assert trust.key_runs(full.repo.state, full.trust_key)[-1]["skip_ladder"] == "owner: one-off"
    assert full.sess.get("skip_ladder") == "owner: one-off"
    text = trust.describe(full.repo.state, full.trust_key, "t1.json")
    assert "untrusted" in text and "skip-ladder: owner: one-off" in text


def test_status_shows_the_trust_level_of_running_jobs(world) -> None:  # type: ignore[no-untyped-def]
    repo = world.repo()
    with trust.editing(repo.state) as data:
        data["keys"]["k"] = {"runs": [entry("smoke"), entry("burnin")]}
    listing = "gpu\n-- queue\n-- runs\nj-burnin: slurm 7 (burnin)\n"
    host = FakeRemote().reply("free -g", 0, listing)
    text = status.status(repo, remote=host)
    assert "j-burnin: slurm 7 (burnin); trust provisional" in text
    assert not any("nvidia-smi" in call for call in host.calls)


def test_skip_ladder_needs_a_reason_and_a_full_run(world) -> None:  # type: ignore[no-untyped-def]
    job = str(world.job())
    with pytest.raises(SystemExit):
        cli.main(
            ["--repo", str(world.repo_root), "run", job, "--mode", "burnin", "--skip-ladder", "x"]
        )


def test_trust_prints_the_record(world, capsys) -> None:  # type: ignore[no-untyped-def]
    job = world.job()
    assert cli.main(["--repo", str(world.repo_root), "trust", str(job)]) == 0
    out = capsys.readouterr().out
    assert f"{Path(job).name}: trust key" in out and "no runs recorded" in out


def test_doctor_names_a_mode_the_spec_cannot_honour() -> None:
    assert spec.modes_problems({"name": "j", "modes": SMOKE}) == []
    bad = spec.modes_problems({"name": "j", "modes": {"smoke": {"name": "x"}}})
    assert bad == ["--mode smoke: modes.smoke may not set name"]


def test_a_declared_utility_job_is_outside_the_ladder(world, capsys) -> None:  # type: ignore[no-untyped-def]
    """`ladder: false` with a reason runs full untrusted (said once); without a reason, or any
    other value, the spec is refused."""
    from vibes_scheduler import spec

    c = world.ctx(world.job(ladder=False, ladder_reason="a code snapshot"), remote=FakeRemote())
    trust.gate(c, None)
    assert "outside the trust ladder (declared): a code snapshot" in capsys.readouterr().out
    assert spec.ladder_problem({"ladder": False}) and spec.ladder_problem({"ladder": "no"})
    assert spec.ladder_problem({}) is None
    capsys.readouterr()
    c.sess["slurm_job"] = "7"
    trust.finished(c, 0, "status: green")
    said = capsys.readouterr().out
    assert "outside the trust ladder (declared)" in said and "untrusted" not in said


def test_a_record_of_the_same_spec_under_another_key_starts_provisional(world, capsys) -> None:  # type: ignore[no-untyped-def]
    """A key kept under a digest that covered the scripts: the spec is the same, the key is new."""
    job = world.job()
    edited = world.ctx(job, remote=FakeRemote())
    with trust.editing(edited.repo.state) as data:
        data["keys"]["oldscripts"] = {
            "spec_digest": trust.spec_digest(job),
            "runs": [entry("smoke"), entry("burnin", envelope="envelopes/e.json")],
        }
    (edited.repo.state / "envelopes").mkdir(parents=True)
    (edited.repo.state / "envelopes" / "e.json").write_text("{}")
    trust.gate(edited, None)  # not refused
    assert edited.inherits == "oldscripts"
    assert edited.baseline == edited.repo.state / "envelopes" / "e.json"
    assert "starts provisional" in capsys.readouterr().out
    edited.sess["slurm_job"] = "7"
    trust.submitted(edited, None)
    rec = trust.load(edited.repo.state)["keys"][edited.trust_key]
    assert rec["inherits"] == "oldscripts"
    rec["runs"][-1].update(exit=0, verdict="green")
    assert trust.level_of(rec).level == "trusted"  # its first green full run
    rec["runs"].append(entry("full", verdict="red"))
    assert trust.level_of(rec).level == "provisional"  # a danger blocks, it does not erase


def test_a_spec_edit_does_not_inherit(world) -> None:  # type: ignore[no-untyped-def]
    old = world.job()
    proven = world.ctx(old, remote=FakeRemote())
    with trust.editing(proven.repo.state) as data:
        data["keys"][proven.trust_key] = {"spec_digest": trust.spec_digest(old), "runs": PROVEN}
    changed = world.ctx(world.job(env={"BATCH": "64"}), remote=FakeRemote())
    with pytest.raises(SystemExit):
        trust.gate(changed, None)


def test_a_descriptive_edit_keeps_the_key_and_a_running_edit_does_not(world) -> None:  # type: ignore[no-untyped-def]
    plan = {"memory_gib": 4, "memory_driver": "one batch"}
    base = {"about": "first", "authorization": "owner said so", "plan": plan}
    key = trust.key_for(world.repo_root, world.job(code_version="v1", **base), {})
    reworded = {
        "about": "reworded",
        "authorization": "owner said so, quoted",
        "checkpoint": "short: reworded too",
        "plan": {"memory_gib": 4, "memory_driver": "two batches, shared"},
        "modes": {"smoke": {"about": "a smoke"}},
    }

    def key_of(**over: object) -> str:
        return trust.key_for(world.repo_root, world.job(code_version="v1", **over), {})

    assert key_of(**reworded) != key  # a modes block was added: it changes what runs
    del reworded["modes"]
    assert key_of(**reworded) == key
    spaced = world.job(code_version="v1", **base)
    spaced.write_text(json.dumps(dict(reversed(json.loads(spaced.read_text()).items())), indent=4))
    assert trust.key_for(world.repo_root, spaced, {}) == key  # reformatted, reordered
    more = {**base, "plan": {"memory_gib": 8, "memory_driver": "one batch"}}
    assert key_of(**more) != key
    assert key_of(env={"B": "2"}, **base) == key  # an ordinary env value keeps the key
    assert key_of(env={"BATCH": "2"}, **base) != key


def test_a_key_under_the_old_digest_carries_its_record_over(world, capsys) -> None:  # type: ignore[no-untyped-def]
    job = world.job(code_version="v1")
    c = world.ctx(job, remote=FakeRemote())
    _, behaviour, raw = c.prior_keys
    assert len({behaviour, raw, c.trust_key}) == 3
    for prior in (raw, behaviour):  # the newer prior wins when both hold a record
        with trust.editing(c.repo.state) as data:
            data["keys"][prior] = {"spec_digest": "raw", "runs": PROVEN}
    trust.gate(c, None)  # not refused: the proven record came along
    rec = trust.load(c.repo.state)["keys"][c.trust_key]
    assert rec["carried_from"] == behaviour
    assert rec["spec_digest"] == trust.spec_digest(job)
    assert trust.level_of(rec).level != "untrusted"
    assert "carries" in capsys.readouterr().out
    assert not trust.carry_priors(c.repo.state, c.trust_key, c.prior_keys)  # once


def test_the_planned_disk_is_not_in_the_key_and_its_old_key_carries_over(world) -> None:  # type: ignore[no-untyped-def]
    plan = {"memory_gib": 4, "memory_driver": "one batch"}
    modes = {"smoke": {"plan": {"disk_gib": 5}}}
    c = world.ctx(world.job(plan={**plan, "disk_gib": 5}, modes=modes), remote=FakeRemote())
    old = trustkey.disk_key(json.loads(c.job_file.read_text()))
    assert old == c.prior_keys[0] != c.trust_key
    with trust.editing(c.repo.state) as data:
        data["keys"][old] = {"runs": PROVEN}
    trust.gate(c, None)
    less = {"smoke": {"plan": {"disk_gib": 1}}}
    again = world.ctx(world.job(plan={**plan, "disk_gib": 1}, modes=less), remote=FakeRemote())
    assert again.trust_key == c.trust_key
    assert trust.level_of(trust.load(c.repo.state)["keys"][c.trust_key]).level != "untrusted"


def test_a_run_that_finished_under_other_settings_is_known(world) -> None:  # type: ignore[no-untyped-def]
    modes = {"smoke": {"env": {"LIMIT": "1"}}}
    c = world.ctx(world.job(modes=modes), remote=FakeRemote(), mode="smoke")
    assert trust.other_settings(c) is None  # never submitted
    trust.submitted(c, None)
    assert trust.other_settings(c) is None
    more = world.job(modes=modes, plan={"memory_gib": 9, "memory_driver": "two batches"})
    assert trust.other_settings(world.ctx(more, remote=FakeRemote(), mode="smoke")) == c.trust_key


def test_doctor_gives_design_advice_and_never_fails_on_it(world, capsys) -> None:  # type: ignore[no-untyped-def]
    repo = world.ctx(world.job(), remote=FakeRemote()).repo
    bare = world.job(max_hours=1, plan={"memory_gib": 4})
    assert spec_doctor.doctor(repo, [bare]) == 0  # advice is never a gate
    said = capsys.readouterr().out
    for line in ("no smoke mode", "no resume", "no measured driver", "max_hours 1 is tight"):
        assert f"advice {bare.name}" in said and line in said
    run_sh = world.repo_root / "jobs" / "run.sh"
    run_sh.write_text(run_sh.read_text() + "\nwith mark_step('train', 'gpu'): pass\n")
    spec_doctor.doctor(repo, [bare])
    assert "mark steps but the spec declares none" in capsys.readouterr().out
    good = world.job(
        modes=SMOKE, self_resumes=True, max_hours=8, steps=[{"name": "train", "kind": "gpu"}],
        plan={"memory_gib": 4, "memory_driver": "peak measured in the 2026-12-10 burn-in"},
    )  # fmt: skip
    spec_doctor.doctor(repo, [good])
    assert "advice" not in capsys.readouterr().out


@pytest.mark.parametrize(
    ("smoke", "full", "longest", "script", "told"),
    [
        ({"max_hours": 0.25}, 2.5, None, "", True),
        ({"max_hours": "${SMOKE_HOURS:-0.25}"}, 2.5, None, "", True),
        ({"max_hours": 0.25}, 2.5, 0.1, "", False),  # its full runs fit in the smoke's time
        ({"max_hours": 0.25}, 0.5, None, "", False),
        ({"max_hours": 0.25, "env": {"LIMIT": "50"}}, 24, None, "", False),
        ({"max_hours": 0.25}, 24, None, 'case "$JOB_MODE" in', False),
    ],
)
def test_a_smoke_that_is_the_whole_job_is_named(smoke, full, longest, script, told) -> None:  # type: ignore[no-untyped-def]
    spec = {"modes": {"smoke": smoke}, "max_hours": full, "self_resumes": True}
    said = advice.design_advice(spec, {"run.sh": script}, longest)
    assert any("the smoke is the whole job" in line for line in said) is told


def test_doctor_reads_the_longest_full_run_for_a_tight_max_hours(world, capsys) -> None:  # type: ignore[no-untyped-def]
    job = world.job(modes=SMOKE, self_resumes=True, max_hours=4)
    repo = world.ctx(job, remote=FakeRemote()).repo
    key = trust.key_for(world.repo_root, job, {})
    full = entry("full", submitted="2026-12-10T10:00:00+0000", finished="2026-12-10T13:00:00+0000")
    with trust.editing(repo.state) as data:
        data["keys"][key] = {"runs": [full]}
    spec_doctor.doctor(repo, [job])
    assert "under 3x the longest recorded full run (3.0 h): raise it to at least 9" in (
        capsys.readouterr().out
    )


def test_a_pulled_run_proves_the_key_it_was_submitted_under(world, capsys) -> None:  # type: ignore[no-untyped-def]
    # tecmo 2026-12-18: a smoke submitted under the old spec, pulled after the spec changed,
    # was credited to the new key; the new key had never run a smoke
    smoke = world.ctx(world.job(modes=SMOKE), remote=FakeRemote(), mode="smoke")
    smoke.sess.data["slurm_job"] = "9"
    trust.submitted(smoke, None)
    old_key = smoke.trust_key
    smoke.trust_key = "new-key"  # the spec changed between submit and pull
    trust.finished(smoke, 0, "status: green")
    assert trust.key_runs(smoke.repo.state, "new-key") == []
    assert trust.key_runs(smoke.repo.state, old_key)[-1]["verdict"] == "green"
    assert f"submitted under key {old_key}" in capsys.readouterr().out


def test_a_rerun_without_slurm_proves_its_new_key(world, capsys) -> None:  # type: ignore[no-untyped-def]
    # tecmo 2026-12-21 on Colab: a smoke rerun under its old name after a spec change was
    # credited to the first submission's key, so the full run was refused twice
    smoke = world.ctx(world.job(modes=SMOKE), remote=FakeRemote(), mode="smoke")
    finish(smoke, 1, "status: red")
    old_key, smoke.trust_key = smoke.trust_key, "new-key"
    finish(smoke, 0, "status: green")
    assert trust.key_runs(smoke.repo.state, "new-key")[-1]["verdict"] == "green"
    assert trust.key_runs(smoke.repo.state, old_key)[-1]["exit"] == 1
    assert "submitted under key" not in capsys.readouterr().out


def test_a_failed_exit_is_never_printed_green(world, capsys) -> None:  # type: ignore[no-untyped-def]
    smoke = world.ctx(world.job(modes=SMOKE), remote=FakeRemote(), mode="smoke")
    finish(smoke, 1, "status: green")
    out = capsys.readouterr().out
    assert "smoke failed, exit 1 (job doctor: green)" in out and "untrusted" in out
