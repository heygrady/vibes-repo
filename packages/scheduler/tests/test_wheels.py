"""Private packages onto a host as locked wheels (wheels.py, docs/scheduler.md#private-packages):
the lock read, the refusals, the build once per locked commit, the staged upload and env, and the
recipe key moving with the wheels. git and uv are stubbed; no process starts."""

from __future__ import annotations

from fnmatch import fnmatch
from pathlib import Path

import pytest
from vibes_scheduler import envs, wheels
from vibes_scheduler.driver import SETUP_KEY
from vibes_scheduler.host import stage_files, stage_wheels

from .conftest import KeepingRemote

SHA = "747778e4adc37767712bf7955dc6958b85200cc2"
GIT = "https://github.com/o/vibes-repo.git?subdirectory=packages%2F{}&tag=x%400.1#" + SHA
LOCK = f"""version = 1

[[package]]
name = "vibes-scheduler"
version = "0.23.2"
source = {{ git = "{GIT.format("scheduler")}" }}
dependencies = [{{ name = "vibes-store" }}, {{ name = "pyarrow" }}]

[[package]]
name = "vibes-store"
version = "0.10.0"
source = {{ git = "{GIT.format("store")}" }}

[[package]]
name = "pyarrow"
version = "21.0.0"
source = {{ registry = "https://pypi.org/simple" }}
"""


def lock(root: Path) -> Path:
    (root / "uv.lock").write_text(LOCK)
    return root


def fake_builds(runner):  # type: ignore[no-untyped-def]
    """git answers 0; `uv build` writes one wheel named for the project folder into --out-dir."""

    def answer(argv: list[str], **_kw: object) -> int:
        if argv[:2] == ["uv", "build"]:
            out, project = Path(argv[argv.index("--out-dir") + 1]), Path(argv[-1])
            out.mkdir(parents=True, exist_ok=True)
            name = {"store": "vibes_store-0.10.0", "scheduler": "vibes_scheduler-0.23.2"}
            (out / f"{name[project.name]}-py3-none-any.whl").write_bytes(b"wheel")
        return 0

    return runner(answer)


def test_the_lock_gives_the_named_package_and_its_private_dependencies(tmp_path: Path) -> None:
    got = wheels.locked(lock(tmp_path), ["vibes-scheduler"])
    assert [(p.name, p.version, p.subdirectory) for p in got] == [
        ("vibes-scheduler", "0.23.2", "packages/scheduler"),
        ("vibes-store", "0.10.0", "packages/store"),  # private dependency; pyarrow is not
    ]
    assert got[1].url == "https://github.com/o/vibes-repo.git" and got[1].commit == SHA
    assert got[1].pin == f"vibes-store==0.10.0@{SHA}"


def test_refusals(tmp_path: Path) -> None:
    lock(tmp_path)
    ok = {"environment": {"recipe": "embed", "packages": ["vibes-store"]}}
    plain = {"environment": {"packages": ["vibes-store"]}}  # no recipe: SETUP_KEY reads the pins
    assert wheels.problem(ok, tmp_path) is None and wheels.problem({}, tmp_path) is None
    assert wheels.problem(plain, tmp_path) is None
    bad = {
        "registry": {"environment": {"recipe": "e", "packages": ["pyarrow"]}},
        "missing": {"environment": {"recipe": "e", "packages": ["nope"]}},
        "not a list": {"environment": {"recipe": "e", "packages": "vibes-store"}},
    }
    why = {k: wheels.problem(job, tmp_path) for k, job in bad.items()}
    assert all(why.values()), why
    assert "not a private package" in str(why["registry"])
    assert "uv.lock" in str(wheels.problem(ok, tmp_path / "nowhere"))


def test_a_wheel_is_built_once_per_locked_commit(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    fake = fake_builds(runner)
    pkg = wheels.locked(lock(tmp_path), ["vibes-store"])[0]
    first = wheels.build(pkg, tmp_path / "cache")
    assert first == tmp_path / "cache" / f"vibes-store-{SHA[:12]}" / first.name
    fetch = next(a for a in fake.calls if "fetch" in a)
    assert fetch[-2:] == ["https://github.com/o/vibes-repo.git", SHA]  # exactly the locked commit
    assert fake.calls[-1][-1].endswith("/src/packages/store")
    assert not (tmp_path / "cache" / f".tmp-vibes-store-{SHA[:12]}").exists()
    calls = len(fake.calls)
    assert wheels.build(pkg, tmp_path / "cache") == first and len(fake.calls) == calls


def test_a_failed_build_says_why_and_keeps_nothing(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    runner(lambda argv, **_kw: 1 if "fetch" in argv else 0)
    pkg = wheels.locked(lock(tmp_path), ["vibes-store"])[0]
    with pytest.raises(SystemExit):
        wheels.build(pkg, tmp_path / "cache")
    assert not (tmp_path / "cache" / f"vibes-store-{SHA[:12]}").exists()


def test_the_recipe_key_moves_with_the_wheels(tmp_path: Path) -> None:
    (tmp_path / "setup.sh").write_text("uv pip install vibes-store\n")
    plain = envs.recipe_digest(tmp_path, "setup.sh", [])
    assert envs.recipe_digest(tmp_path, "setup.sh", [], []) == plain
    a = envs.recipe_digest(tmp_path, "setup.sh", [], ["vibes_store-0.10.0-py3-none-any.whl"])
    b = envs.recipe_digest(tmp_path, "setup.sh", [], ["vibes_store-0.10.1-py3-none-any.whl"])
    assert len({plain, a, b}) == 3


def test_run_ships_the_wheels_and_points_setup_at_them(world, runner) -> None:  # type: ignore[no-untyped-def]
    """`stage_wheels` adds the upload; `stage_files` exports UV_FIND_LINKS and UV_CONSTRAINT in
    job.env (sourced by the driver, a container's setup and Colab alike) and keys the recipe."""
    fake_builds(runner)
    lock(world.repo_root)
    remote = KeepingRemote()
    remote.reply("-exec perl")
    env = {"recipe": "embed", "packages": ["vibes-scheduler"]}
    c = world.ctx(world.job(environment=env), remote=remote)
    stage_wheels(c)
    assert c.wheels is not None
    up = c.job["uploads"][-1]
    assert up["dest"] == f"{c.remote}/wheels" and wheels.CONSTRAINTS in up["paths"]
    staged = Path(up["root"])
    assert sorted(p.name for p in staged.iterdir()) == sorted(up["paths"])
    pins = (staged / wheels.CONSTRAINTS).read_text().splitlines()
    assert [p for p in pins if not p.startswith("#")] == [
        "vibes-scheduler==0.23.2",
        "vibes-store==0.10.0",
    ]
    assert f"# vibes-store at {SHA}" in pins
    stage_files(c, {"container": False, "build": None, "cpus": 1}, 1.0)
    sent = {cmd.split("/")[-1]: data.decode() for cmd, data in remote.sent.items()}
    assert f"export UV_FIND_LINKS={c.remote}/wheels\n" in sent["job.env"]
    assert f"export UV_CONSTRAINT={c.remote}/wheels/{wheels.CONSTRAINTS}\n" in sent["job.env"]
    keyed = envs.plan_for(c.repo, c.conf, c.job, None, c.wheels.key)
    unkeyed = envs.plan_for(c.repo, c.conf, c.job)
    assert keyed and unkeyed and keyed.digest != unkeyed.digest
    assert keyed.digest in sent["driver.sh"]


def test_with_no_recipe_the_pin_file_is_part_of_the_setup_key() -> None:
    """A job with no recipe sets up in its run folder when SETUP_OK lacks the current SETUP_KEY,
    which hashes every `requirements*.txt` it finds: the pin file is one, so a moved pin sets up
    again."""
    assert "-name 'requirements*.txt'" in SETUP_KEY
    assert fnmatch(wheels.CONSTRAINTS, "requirements*.txt")
