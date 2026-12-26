"""`new`: a job that starts portable, and what `doctor` says about one that is not."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import Host, cli, drive_spec, matching, portability, spec, spec_doctor

from .conftest import World


def make(world: World, *args: str) -> int:
    base = ["--repo", str(world.repo_root), "new"]
    return cli.main([*base, *args, "--reads", "pages/in", "--writes", "sizes"])


@pytest.mark.parametrize("shape", ["parts", "result"])
def test_the_template_passes_every_rule_and_names_no_host(
    world: World, capsys: pytest.CaptureFixture[str], shape: str
) -> None:
    assert make(world, shape, "page-sizes", "--recipe", "tiny") == 0
    path = world.repo_root / "jobs" / "page-sizes.json"
    raw = json.loads(path.read_text())
    script = (world.repo_root / raw["run_script"]).read_text()
    assert spec.checkpoint_problem(raw) is None and spec.plan_problems(raw) == []
    assert spec.modes_problems(raw) == [] and matching.problem(raw, {"box"}) is None
    assert portability.warnings(world.repo_root, raw, {"run": script}, {}) == []
    assert "/workspace" not in script and '. "$JOB_LIB"' in script
    capsys.readouterr()
    assert spec_doctor.doctor(world.repo(), [path]) == 0
    assert spec_doctor.doctor(world.repo(), [path.parent]) == 0  # a folder of job files
    assert "ok page-sizes.json" in capsys.readouterr().out


def test_it_never_overwrites(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    assert make(world, "parts", "a", "--recipe", "tiny") == 0
    kept = (world.repo_root / "jobs" / "a_run.sh").read_text()
    (world.repo_root / "jobs" / "a.json").unlink()
    with pytest.raises(SystemExit):
        make(world, "result", "a", "--recipe", "tiny")
    assert "nothing written" in capsys.readouterr().err
    assert (world.repo_root / "jobs" / "a_run.sh").read_text() == kept
    assert not (world.repo_root / "jobs" / "a.json").exists()


def test_a_recipe_the_repo_has_is_shared_not_copied(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    make(world, "parts", "a", "--recipe", "tiny")
    make(world, "parts", "b", "--recipe", "tiny")
    jobs = world.repo_root / "jobs"
    assert json.loads((jobs / "b.json").read_text())["setup_script"] == "jobs/tiny_setup.sh"
    assert len(list(jobs.glob("tiny*"))) == 1
    with pytest.raises(SystemExit):
        make(world, "parts", "c")
    assert "this repo has: tiny" in capsys.readouterr().err


# --- doctor's two warnings ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("path", "is_login"),
    [
        (".local/keys/drive-reader.json", True),
        ("conf/rclone.conf", True),
        (".env", True),
        ("my-service-account.json", True),
        (".env.example", False),
        ("models/tokenizer.json", False),
        ("packages/keyed-sources/src", False),
        ("inputs/keys/keys.parquet", False),
    ],
)
def test_an_uploaded_login_is_named(tmp_path: Path, path: str, is_login: bool) -> None:
    (tmp_path / path).parent.mkdir(parents=True, exist_ok=True)
    (tmp_path / path).write_text("x")
    found = portability.credentials(tmp_path, {"uploads": [{"paths": [path]}]})
    assert found == ([path] if is_login else [])


def test_the_uploads_own_root_can_be_the_key_folder(tmp_path: Path) -> None:
    (tmp_path / ".local" / "keys").mkdir(parents=True)
    (tmp_path / ".local" / "keys" / "drive-reader.json").write_text("x")
    up = {"root": ".local/keys", "paths": ["drive-reader.json"]}
    assert portability.credentials(tmp_path, {"uploads": [up]}) == ["drive-reader.json"]


def test_a_login_inside_an_uploaded_folder_is_found(tmp_path: Path) -> None:
    (tmp_path / "code").mkdir()
    (tmp_path / "code" / ".env").write_text("x")
    up: dict[str, Any] = {"paths": ["code"]}
    assert portability.credentials(tmp_path, {"uploads": [up]}) == ["code/.env"]
    up["exclude"] = [".env"]
    assert portability.credentials(tmp_path, {"uploads": [up]}) == []


@pytest.mark.parametrize(
    ("line", "tied"),
    [
        ("cp x /content/drive/MyDrive/projects/a", True),
        ("rclone copy gdrive-pod:x y", True),
        ("ls /home/me/gpu-jobs/shared", True),
        ("# reads /content/drive by hand", False),
        ('cat "$DRIVE_IN_MODEL/config.json"', False),
        ("cat /home/melissa/x", False),
    ],
)
def test_a_drive_job_that_names_a_place_is_warned_about(
    tmp_path: Path, line: str, tied: bool
) -> None:
    hosts = {"box": {"root": "/home/me/gpu-jobs"}}
    job = {"drive": {"writes": "x"}}
    assert bool(portability.warnings(tmp_path, job, {"r.sh": line}, hosts)) is tied
    # without `drive`, Drive's own paths are the job's business; another machine's home never is
    assert bool(portability.warnings(tmp_path, {}, {"r.sh": line}, hosts)) is ("/home/me/" in line)


HOSTS: dict[str, Any] = {
    "box": {"root": "/home/me/gpu-jobs"},
    "l4": {"kind": "colab", "gpu": "L4"},
    "pod": {"kind": "ssh", "root": "/workspace/gpu-jobs"},
}


def test_a_spec_that_names_a_hosts_home_is_warned_about_and_its_prose_is_not(
    tmp_path: Path,
) -> None:
    job = {"env": {"MODELS": "/home/me/models"}, "about": "was /content/x once"}
    (said,) = portability.warnings(tmp_path, job, {}, HOSTS)
    assert "/home/me" in said and "$ASSET_<NAME>" in said
    assert portability.warnings(tmp_path, {"env": {"A": "/workspace/job/x"}}, {}, HOSTS) == []


def test_a_container_only_one_host_runs_is_warned_about(tmp_path: Path) -> None:
    job: dict[str, Any] = {"host": {"container": "img"}}
    (said,) = portability.warnings(tmp_path, job, {}, HOSTS)
    assert "only box runs containers" in said and "`environment` recipe" in said
    assert portability.warnings(tmp_path, {"host": {"container": False}}, {}, HOSTS) == []
    job["not_on"] = {"colab": "why", "ssh": "why"}  # it says it belongs to one host, and why
    assert portability.warnings(tmp_path, job, {}, HOSTS) == []


def test_a_new_job_states_its_tier(world: World) -> None:
    make(world, "parts", "a", "--recipe", "tiny")
    make(world, "parts", "b", "--recipe", "tiny", "--tier", "l4")
    jobs = world.repo_root / "jobs"
    host = json.loads((jobs / "a.json").read_text())["host"]
    assert host["tier"] == "cpu" and "gpu" not in host and "gpus" not in host
    assert json.loads((jobs / "b.json").read_text())["host"]["tier"] == "l4"


# --- one Drive folder, wherever the host's login starts -----------------------------------------


@pytest.mark.parametrize(
    ("start", "root"),
    [
        (None, "rclone:gdrive:projects/scans"),
        ("projects", "rclone:gdrive:scans"),
        ("projects/scans", "rclone:gdrive:"),
        ("projects/scans-old", None),
        ("projects/other", None),
    ],
)
def test_a_login_rooted_elsewhere_still_reaches_the_repos_folder(
    start: str | None, root: str | None
) -> None:
    raw = {"rclone_remote": "gdrive", **({"drive_root": start} if start else {})}
    conf = Host("mac", "", "/r", (), raw, "projects/scans")
    problem = drive_spec.login_problem(conf)
    if root is None:
        assert problem and "second copy" in problem
    else:
        assert problem is None and drive_spec.root_spec(conf) == root
