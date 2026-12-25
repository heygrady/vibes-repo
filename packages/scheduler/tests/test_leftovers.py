"""Design goal: a job that reads a folder nothing in it provides is said to depend on another job's
leftovers, and one that brings or makes its own folders is left alone (docs/portable-jobs.md, "Data
another job left")."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import matching, portability
from vibes_scheduler.leftovers import left_by_another
from vibes_scheduler.where import where

from .conftest import World

STORE = "/workspace/base/full/blocks.sqlite"


def left(tmp_path: Path, script: str = "", **job: Any) -> list[str]:
    (tmp_path / "setup.sh").write_text(script)
    return left_by_another(tmp_path, {"setup_script": "setup.sh", **job})


@pytest.mark.parametrize(
    "job",
    [
        {"env": {"STORE": STORE}},
        {"env": {"STORE": f"${{STORE:-{STORE}}}"}},
        {"requires": [STORE]},
        {"modes": {"smoke": {"env": {"STORE": STORE}}}},
        {"env": {"STORE": STORE}, "uploads": [{"dest": "/workspace/based"}]},
        {"env": {"STORE": STORE}, "assets": {"base": "v1"}},  # it is read as $ASSET_BASE
    ],
)
def test_a_folder_nothing_provides_is_named(tmp_path: Path, job: dict[str, Any]) -> None:
    assert left(tmp_path, f'[ -f "{STORE}" ] && cp "{STORE}" /workspace/job/x', **job) == [
        "/workspace/base"
    ]


@pytest.mark.parametrize(
    "job",
    [
        {"env": {"STORE": "$ASSET_BASE/blocks.sqlite", "IN": "/workspace/job/in/x"}},
        {"env": {"STORE": STORE}, "uploads": [{"dest": "/workspace/base"}]},
        {"env": {"HF_HOME": "/workspace/hf", "PIP_CACHE_DIR": "/workspace/pip"}},
        {"env": {"X_CACHE_HOME": "/workspace/x", "MODEL": "/workspace/x/models/m"}},
        {"env": {"OUT_ROOT": "/workspace/mine", "TAG": "a"}, "outputs_dir": "/workspace/mine/a"},
        {"env": {"LD_LIBRARY_PATH": "/workspace/lib", "YIELD_FILE": "/workspace/y/YIELD"}},
        {"about": f"was {STORE} once"},
    ],
)
def test_what_the_job_brings_or_its_tools_fill_is_not(tmp_path: Path, job: dict[str, Any]) -> None:
    assert left(tmp_path, **job) == []


@pytest.mark.parametrize(
    "script",
    [
        "mkdir -p /workspace/base/full",
        'V=${ENV_DIR:+$ENV_DIR/v}\nV=${V:-/workspace/base}\n[ -x "$V" ] || uv venv "$V"',
        'B=/workspace/base\nln -sfn "$ASSET_IN/x" "$B/full"',
        "tar -C /workspace/base \\\n  -xf in.tar",
        "true; tar -xf in.tar -C /workspace/base",
        "python fetch.py --out /workspace/base/full",
        f"echo a > {STORE}",
        "# reads it\nbash more.sh",
    ],
)  # fmt: skip
def test_what_its_own_scripts_make_is_not(tmp_path: Path, script: str) -> None:
    (tmp_path / "more.sh").write_text("git clone https://x /workspace/base\n")
    assert left(tmp_path, script, env={"STORE": STORE}) == []


def test_reading_it_or_writing_beside_it_does_not_make_it(tmp_path: Path) -> None:
    script = (
        f"# mkdir -p /workspace/base\ncp {STORE} out\ntar -C /workspace/base -cf a.tar .\n"
        "mkdir -p /workspace/base/logs\nA=$B\nB=$A\nls $A > list"
    )
    assert left(tmp_path, script, env={"STORE": STORE}) == ["/workspace/base"]


def test_doctor_names_the_fix_and_where_never_calls_it_a_fit(world: World, capsys: Any) -> None:
    path = world.job(env={"STORE": STORE})
    (said,) = portability.warnings(world.repo_root, json.loads(path.read_text()), {}, {"box": {}})
    assert "/workspace/base" in said and "asset" in said and "`drive` read" in said
    assert where(world.repo(), path, {}) == 1
    row = capsys.readouterr().out.splitlines()[-1]
    assert "?" in row and "needs /workspace/base, which only another job's leftovers provide" in row
    assert where(world.repo(), path, {}, as_json=True) == 1
    body = json.loads(capsys.readouterr().out)
    assert body["leftovers"] == ["/workspace/base"] and body["hosts"][0]["fits"] is False
    assert where(world.repo(), world.job(name="t2"), {}) == 0


def test_a_run_is_not_refused_for_it(world: World) -> None:
    c = world.ctx(world.job(env={"STORE": STORE}))
    assert matching.gate(c).fits
