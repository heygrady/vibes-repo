"""Design goal: a `workspace` upload carries the uv closure a job needs (what uv itself reads: the
workspace members and uv.lock's dependency edges), so adding a member never breaks a spec, and a
spec still runs straight through the scheduler; the doctor names hand lists that miss closure."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_scheduler.workspace import closure, expand_upload, members, problems, workspace_paths


def make_member(root: Path, folder: str, name: str, parts: tuple[str, ...] = ("src",)) -> None:
    d = root / folder
    d.mkdir(parents=True, exist_ok=True)
    (d / "pyproject.toml").write_text(f'[project]\nname = "{name}"\nversion = "0"\n')
    for part in parts:
        if part == "README.md":
            (d / part).write_text("r")
        else:
            (d / part).mkdir(exist_ok=True)
            (d / part / "m.py").write_text("x = 1\n")


def lock(root: Path, edges: dict[str, dict[str, list[str]]]) -> None:
    """uv.lock with `edges[name] = {"dependencies": [...], "dev": [...], "extra": [...]}`."""
    out = "version = 1\n"
    for name, groups in edges.items():
        out += f'\n[[package]]\nname = "{name}"\nversion = "0"\n'
        for d in groups.get("dependencies", []):
            out += f'[[package.dependencies]]\nname = "{d}"\n'
        for d in groups.get("extra", []):
            out += f'[[package.optional-dependencies.x]]\nname = "{d}"\n'
        for d in groups.get("dev", []):
            out += f'[[package.dev-dependencies.dev]]\nname = "{d}"\n'
    (root / "uv.lock").write_text(out)


@pytest.fixture
def uv(tmp_path: Path) -> Path:
    root = tmp_path / "uvws"
    root.mkdir()
    (root / "pyproject.toml").write_text(
        '[project]\nname = "root"\n[tool.uv.workspace]\n'
        'members = ["packages/*", "tools/job"]\nexclude = ["packages/skip"]\n'
    )
    make_member(root, "packages/a", "pkg-a", ("src", "README.md", "resources"))
    make_member(root, "packages/b", "pkg_b")
    make_member(root, "packages/c", "pkg-c")
    make_member(root, "packages/d", "pkg-d")
    make_member(root, "packages/skip", "pkg-skip")
    make_member(root, "tools/job", "job", ("src",))
    lock(
        root,
        {
            "job": {"dependencies": ["pkg-a", "requests"]},
            "pkg-a": {"extra": ["pkg-b"]},
            "pkg-b": {"dev": ["pkg-c"]},
            "pkg-c": {},
            "pkg-d": {},
        },
    )
    return root


def test_members_follow_uv_globs_exclude_and_normalised_names(uv: Path) -> None:
    assert members(uv) == {
        "pkg-a": "packages/a",
        "pkg-b": "packages/b",
        "pkg-c": "packages/c",
        "pkg-d": "packages/d",
        "job": "tools/job",
    }


def test_closure_follows_dependencies_optional_and_dev_and_refuses_a_non_member(uv: Path) -> None:
    assert closure(uv, ["job"]) == ["job", "pkg-a", "pkg-b", "pkg-c"]
    assert closure(uv, ["pkg_d"]) == ["pkg-d"]
    with pytest.raises(ValueError, match="not-here"):
        closure(uv, ["not-here"])


def test_workspace_paths_are_the_roots_member_manifests_and_closure_parts(uv: Path) -> None:
    paths = workspace_paths(uv, ["job"])
    assert paths[:2] == ["pyproject.toml", "uv.lock"]
    for folder in ("packages/a", "packages/b", "packages/c", "packages/d", "tools/job"):
        assert f"{folder}/pyproject.toml" in paths
    assert "packages/skip/pyproject.toml" not in paths
    parts = {"packages/a/src", "packages/a/README.md", "packages/a/resources", "tools/job/src"}
    assert parts <= set(paths)
    assert "packages/d/src" not in paths  # not in the closure
    assert len(paths) == len(set(paths))
    # a new member the job depends on appears with no spec edit
    make_member(uv, "packages/e", "pkg-e")
    lock(uv, {"job": {"dependencies": ["pkg-e"]}, "pkg-e": {}})
    assert "packages/e/src" in workspace_paths(uv, ["job"])


def test_expand_upload_keeps_extras_data_and_options_and_leaves_hand_lists(uv: Path) -> None:
    (uv / "legacy").mkdir()
    data = uv / "package-data.json"
    data.write_text(json.dumps({"data": {"pkg_a": ["legacy", "gone"]}}))
    up = {"dest": "/d", "workspace": ["job"], "paths": ["run.py"], "chunk_mb": 5}
    out = expand_upload(uv, up, data)
    assert "workspace" not in out and out["chunk_mb"] == 5 and "node_modules" in out["exclude"]
    assert out["paths"][-1] == "run.py" and "legacy" in out["paths"] and "gone" not in out["paths"]
    assert "workspace" in up  # the input is not changed
    hand = {"dest": "/d", "paths": ["uv.lock"]}
    assert expand_upload(uv, hand) is hand
    assert expand_upload(uv, {**up, "exclude": ["x"]})["exclude"] == ["x"]


def test_doctor_reports_a_hand_list_missing_closure_and_absent_extras(uv: Path) -> None:
    (uv / "run.sh").write_text("uv sync --package job\n")
    hand = {
        "run_script": "run.sh",
        "uploads": [{"dest": "/d", "paths": ["pyproject.toml", "uv.lock", "tools/job/src"]}],
    }
    bad, warn = problems(uv, hand)
    assert len(bad) == 1 and "packages/a/pyproject.toml" in bad[0] and "workspace" in bad[0]
    derived = {
        "run_script": "run.sh",
        "uploads": [{"dest": "/d", "workspace": ["job"], "paths": [".local/in.jsonl", "${RUN}/x"]}],
    }
    bad, warn = problems(uv, derived)
    assert bad == [] and warn == ["uploads[0]: .local/in.jsonl is absent from this checkout"]
    bad, _ = problems(uv, {"uploads": [{"dest": "/d", "workspace": ["nope"]}]})
    assert "nope" in bad[0]


def test_a_templated_root_reads_the_checkout_and_a_real_root_stays_strict(
    uv: Path, tmp_path: Path
) -> None:
    (uv / "run.sh").write_text("uv sync --package job\n")
    up = {"root": "${EXPORT}/repo", "dest": "/d", "workspace": ["job"], "paths": ["run.sh"]}
    # the doctor stands the checkout in for the launch-time export: nothing is absent
    assert problems(uv, {"run_script": "run.sh", "uploads": [up]}) == ([], [])
    assert "packages/a/src" in expand_upload(uv, up)["paths"]
    # a templated extra that is absent from the checkout is still named
    gone = {**up, "paths": ["missing.txt"]}
    _, warn = problems(uv, {"uploads": [gone]})
    assert warn == ["uploads[0]: missing.txt is absent from this checkout"]
    # a hand list under a variable root has no stand-in to check against: no false alarms
    other = {"root": "${EXPORT}/elsewhere", "dest": "/d", "paths": ["only-in-export"]}
    assert problems(uv, {"run_script": "run.sh", "uploads": [other]}) == ([], [])
    # after substitution the root is real and the same entry resolves against it
    export = tmp_path / "export"
    (export / "repo").mkdir(parents=True)
    (export / "repo" / "pyproject.toml").write_text((uv / "pyproject.toml").read_text())
    real = {**up, "root": str(export / "repo")}
    with pytest.raises(OSError):
        expand_upload(export, real)  # no uv.lock in the export: strict, not silent
