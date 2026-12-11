"""Design goal: a `workspace` upload carries the uv closure a job needs (what uv itself reads: the
workspace members and uv.lock's dependency edges), so adding a member never breaks a spec, and a
spec still runs straight through the scheduler; the doctor names hand lists that miss closure."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest
from vibes_scheduler import commands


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


def test_a_spec_with_workspace_runs_straight_through_the_scheduler(world, uv: Path, capsys) -> None:  # type: ignore[no-untyped-def]
    repo = world.repo_root  # the fixture repo becomes the uv workspace
    (repo / "pyproject.toml").write_text((uv / "pyproject.toml").read_text())
    for folder in ("packages", "tools"):
        shutil.copytree(uv / folder, repo / folder)
    shutil.copy(uv / "uv.lock", repo / "uv.lock")
    job = world.job(
        uploads=[{"workspace": ["job"], "paths": ["code"], "dest": "/workspace/job/code"}]
    )
    assert commands.run(world.ctx(job)) == 0
    dest = world.host_root / "runs" / "t1" / "code"
    assert (dest / "packages/b/src/m.py").read_text() == "x = 1\n"  # a closure member
    assert (dest / "packages/d/pyproject.toml").exists()  # every member's manifest
    assert not (dest / "packages/d/src").exists()  # not in the closure
    assert (dest / "code/main.py").exists() and (dest / "uv.lock").exists()
    assert commands.doctor(world.repo(), [job]) == 0
