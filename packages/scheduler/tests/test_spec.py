"""Design goal (docs/spec.md): a job file that breaks an owner rule is refused before anything is
submitted, each refusal naming the rule; the plan fields are a warning until a repo
requires them."""

from __future__ import annotations

from vibes_scheduler import spec


def test_a_job_that_saves_nothing_until_it_ends_is_refused() -> None:
    assert spec.checkpoint_problem({"max_hours": 3}) is not None
    assert spec.checkpoint_problem({"max_hours": 3, "page_marker": "receipt.json"}) is None


def test_short_never_ties_the_bound_and_every_exception_needs_a_reason() -> None:
    assert spec.checkpoint_problem({"max_hours": 0.34, "checkpoint": "short: one chunk"}) is None
    # max_hours is a generous runaway backstop, never a reason to refuse (owner 2026-11-29)
    assert spec.checkpoint_problem({"max_hours": 4, "checkpoint": "short: one chunk"}) is None
    assert spec.checkpoint_problem({"max_hours": 0.2, "checkpoint": "short:"})
    job = {"max_hours": 12, "checkpoint": "end-only: moves to shards in 261108-x"}
    assert spec.checkpoint_problem(job) is None
    assert "261108-x" in (spec.end_only_warning(job) or "")


def test_a_held_job_waits_for_the_owners_go() -> None:
    assert spec.held({"authorization": "HELD: owner's go pending"})
    assert spec.held({"authorization": "owner 2026-11-16: go"}) is None


def test_resume_needs_a_job_that_writes_parts() -> None:
    assert spec.resume_problem({"name": "a", "page_marker": "r.json"}) is None
    assert spec.resume_problem({"name": "a", "checkpoint": "short: x"}) is None
    assert "does not checkpoint" in (spec.resume_problem({"name": "a"}) or "")


def test_a_self_resuming_job_may_resume_and_counts_as_saving_as_it_goes() -> None:
    job = {"name": "a", "self_resumes": "skips shards that hold DONE"}
    assert spec.resume_problem(job) is None
    assert spec.checkpoint_problem(job) is None
    assert spec.checkpoint_problem({"self_resumes": True}) is None
    assert "saves nothing" in (spec.checkpoint_problem({"self_resumes": False}) or "")
    assert spec.resume_problem({"name": "a", "self_resumes": True}) is None


def test_resource_plan_fields_are_listed_when_missing() -> None:
    full = {
        "max_hours": 1,
        "host": {"mem_gb": 8, "cpus": 2, "gpus": 1},
        "plan": {"memory_gib": 4.2, "memory_driver": "models", "disk_gib": 8},
    }
    assert spec.plan_problems(full) == []
    gaps = spec.plan_problems({"host": {"mem_gb": 8}})
    assert "max_hours" in gaps and "host.cpus" in gaps and "plan.memory_driver" in gaps


def test_assets_become_env_paths_and_a_verified_check() -> None:
    job = {"assets": {"corpus": "abc123", "block-store": "2026-11-08"}}
    env = spec.asset_env(job, "/h/assets")
    assert env == {
        "ASSET_BLOCK_STORE": "/h/assets/block-store/2026-11-08",
        "ASSET_CORPUS": "/h/assets/corpus/abc123",
    }
    check = spec.asset_check(job, "/h/assets")
    assert "test -f /h/assets/corpus/abc123/VERIFIED || echo missing corpus@abc123" in check
    assert spec.asset_check({}, "/h/assets") == "true"


def test_thread_caps_divide_the_cpus_by_the_workers() -> None:
    assert spec.thread_caps({"env": {"WORKERS": "10"}}, 24)["OMP_NUM_THREADS"] == "2"
    assert (
        spec.thread_caps({"host": {"workers": 4}, "env": {"WORKERS": "10"}}, 24)["MKL_NUM_THREADS"]
        == "6"
    )
    assert spec.thread_caps({}, 8)["OPENBLAS_NUM_THREADS"] == "8"
    assert spec.thread_caps({"env": {"WORKERS": "99"}}, 8)["OMP_NUM_THREADS"] == "1"


def test_a_request_needs_headroom_over_the_planned_peak_or_a_declared_reason() -> None:
    def job(mem: float, peak: float) -> dict:
        return {"host": {"mem_gb": mem}, "plan": {"memory_gib": peak}}

    assert spec.headroom_problem(job(16, 10)) is None  # 1.6x
    assert spec.headroom_problem(job(12.5, 10)) is None  # exactly 1.25x
    problem = spec.headroom_problem(job(12, 10))
    assert problem and "needs 12.5" in problem and "tight" in problem
    assert spec.headroom_problem({"host": {"mem_gb": 8}}) is None  # no plan: plan_problems says so


def test_preflight_refuses_a_tight_request_and_warns_on_a_declared_one(world, capsys) -> None:  # type: ignore[no-untyped-def]
    import pytest
    from vibes_scheduler.host import preflight

    plan = {"memory_gib": 1, "memory_driver": "fixture", "disk_gib": 0}
    with pytest.raises(SystemExit):
        preflight(world.ctx(world.job(plan=plan)))
    assert "under 1.25x" in capsys.readouterr().err
    preflight(world.ctx(world.job(plan={**plan, "tight": "measured flat, one phase"})))
    assert "declared tight: measured flat" in capsys.readouterr().out


def test_a_gpu_job_over_the_card_ceiling_is_refused() -> None:
    job = {"plan": {"vram_gib": 30.3}}
    assert "over the card ceiling 28" in (spec.vram_problem(job) or "")
    assert spec.vram_problem({"plan": {"vram_gib": 24}}) is None
    assert spec.vram_problem({"host": {"gpus": 0}, "plan": {"vram_gib": 40}}) is None


def test_a_gpu_job_without_a_card_peak_is_warned() -> None:
    assert "plan.vram_gib not stated" in (spec.vram_warning({"plan": {}}) or "")
    assert spec.vram_warning({"plan": {"vram_gib": 12}}) is None
    assert spec.vram_warning({"host": {"gpus": 0}}) is None


def test_expandable_segments_is_refused_in_env_and_scripts() -> None:
    job = {"env": {"PYTORCH_CUDA_ALLOC_CONF": "expandable_segments:True"}}
    texts = {
        "jobs/a_run.sh": "export PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True\npython x.py\n",
        "jobs/a_setup.sh": "uv sync\n",
    }
    found = spec.script_problems(job, texts)
    assert len(found) == 2
    assert found[0].startswith("env PYTORCH_CUDA_ALLOC_CONF") and found[1].startswith(
        "jobs/a_run.sh"
    )
    assert spec.script_problems({}, {"jobs/b_run.sh": "python x.py\n"}) == []
