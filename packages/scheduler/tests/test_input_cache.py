"""Design goal: `clean --older-than` also empties the host's Drive cache of inputs no run has used
for a week, keeps one a run links to, and never fails a host that ran no job."""

from __future__ import annotations

import json

import pytest
from vibes_scheduler import cli
from vibes_scheduler.input_cache import clean_inputs

from .conftest import FakeRemote, World

ENTRY = "projects__me__set a/0123abcd"


def host_with(listing: str, links: str = "") -> FakeRemote:
    return (
        FakeRemote()
        .reply("for d in */*/", 0, listing)
        .reply("-type l -exec", 0, links)
        .reply("rm -rf", 0, "")
    )


def test_an_unused_input_goes_and_is_looked_at_again_first(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    host = host_with(f"{3 * 2**20} {ENTRY}\n")
    clean_inputs(world.repo(), remote=host, dry_run=True)
    assert not any("rm -rf" in c for c in host.calls)
    clean_inputs(world.repo(), remote=host)
    (gone,) = [c for c in host.calls if "rm -rf" in c]
    folder = f"{world.host_root}/drive-cache/{ENTRY}"
    assert f"rm -rf -- '{folder}'" in gone
    assert gone.index("-mmin +10080") < gone.index("rm -rf")
    assert f"would remove a cached input: {ENTRY} (3.0 GiB" in capsys.readouterr().out


def test_an_input_a_run_links_to_stays(world: World, capsys: pytest.CaptureFixture[str]) -> None:
    link = f"{world.host_root}/runs/r1/inputs/a\t../../../drive-cache/{ENTRY}\n"
    host = host_with(f"10 {ENTRY}\n", links=link)
    assert clean_inputs(world.repo(), remote=host) == 0
    assert not any("rm -rf" in c for c in host.calls)
    assert "runs/r1/inputs/a uses it" in capsys.readouterr().out


def test_a_local_host_no_job_has_used_is_nothing_to_clean(
    world: World, capsys: pytest.CaptureFixture[str]
) -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["mac"] = {"kind": "local"}
    path.write_text(json.dumps(data))
    argv = ["--repo", str(world.repo_root), "clean", "--older-than", "7d", "--host", "mac"]
    assert cli.main(argv) == 0
    assert "no job has run on mac" in capsys.readouterr().out
