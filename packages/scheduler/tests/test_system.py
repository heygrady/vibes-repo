"""Design goal: a job names its Debian packages once, and every kind of host meets the list its own
way or refuses before anything is sent (docs/spec.md, "System packages")."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest
from vibes_scheduler import (
    Host,
    commands,
    host,
    matching,
    pod_host,
    portability,
    system,
    system_host,
)
from vibes_scheduler.driver import request
from vibes_scheduler.matching import match, problem

from .conftest import FakeRemote, KeepingRemote, World

LIST = ["poppler-utils", "libgomp1"]
ALL = ("ca-certificates", "libgomp1", "poppler-utils")
OURS = """# why it exists
FROM docker.io/library/ubuntu:24.04
RUN apt-get update -qq \\
    && apt-get install -y -qq --no-install-recommends \\
       # the reader
       poppler-utils ca-certificates \\
    && rm -rf /var/lib/apt/lists/*
COPY --from=ghcr.io/astral-sh/uv:0.13.7 /uv /uvx /usr/local/bin/
"""


def job(**want: Any) -> dict[str, Any]:
    return {"name": "a", "host": {"gpus": 0, **want}}


# --- the list ------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "asked", ["poppler-utils", [], ["Poppler"], ["a b"], ["x;id"], ["$(id)"], ["-y"], ["x=1.2"],
              ["x/noble"], ["libc6-"], ["a"], [3], ["ok", "../x"]],
)  # fmt: skip
def test_only_debian_package_names_reach_a_shell_or_an_image(asked: Any, tmp_path: Path) -> None:
    assert "host.system" in str(problem(job(system=asked), {"box"}))
    with pytest.raises(ValueError, match=r"host\.system"):
        request(job(system=asked), tmp_path, "r", boxes=True)


def test_a_list_and_a_container_in_one_job_are_refused() -> None:
    assert "keep `system`" in str(problem(job(system=LIST, container="img"), {"box"}))
    assert problem(job(system=[*LIST, "g++"], container=False), {"box"}) is None


# --- a host with containers ----------------------------------------------------------------------


def test_the_image_is_made_from_the_list_whatever_its_order(tmp_path: Path) -> None:
    a = request(job(system=LIST), tmp_path, "r", boxes=True)
    b = request(job(system=["ca-certificates", *reversed(LIST)]), tmp_path, "r", boxes=True)
    other = request(job(system=["gcc"]), tmp_path, "r", boxes=True)
    assert a["container"] == b["container"] != other["container"]
    assert a["container"].startswith("localhost/r-system:")
    text = a["build"].decode()
    assert " ".join(ALL) in text and "FROM docker.io/library/ubuntu:24.04" in text
    assert "ghcr.io/astral-sh/uv:0.13.7 /uv /uvx /usr/local/bin/" in text
    assert request(job(system=LIST), tmp_path, "r")["container"] is False


def test_a_whole_submit_builds_and_mounts_as_a_containerfile_does(world: World) -> None:
    def driver_of(**want: Any) -> tuple[str, bytes]:
        remote = KeepingRemote()
        for needle in ("find ", "sbatch", "echo "):
            remote.reply(needle, 0, "7\n")
        c = world.ctx(world.job(host=job(**want)["host"]), remote=remote)
        host.stage_files(c, request(c.job, world.repo_root, "r", boxes=True), 1)
        sent = {k.rsplit("/", 1)[-1]: v for k, v in remote.sent.items()}
        return sent["driver.sh"].decode(), sent["Containerfile"]

    (world.repo_root / "box.Containerfile").write_text(OURS)
    listed, made = driver_of(system=LIST)
    built, _ = driver_of(container={"build": "box.Containerfile"})
    tag = system.image("r", "system", made)
    assert f"podman image exists {tag} ||" in listed
    assert listed.replace(tag, "IMG") == built.replace(
        system.image("r", "box", OURS.encode()), "IMG"
    )


# --- a Debian machine ----------------------------------------------------------------------------


def test_the_debian_script_holds_the_names_and_the_pinned_uv() -> None:
    text = system_host.debian_script(ALL)
    assert "for p in ca-certificates libgomp1 poppler-utils; do" in text
    assert "install -y -qq --no-install-recommends $need" in text
    for script in (text, pod_host.TOOLS):
        assert "https://astral.sh/uv/0.13.7/install.sh" in script


def test_a_debian_machine_says_what_was_added(world: World, capsys: Any) -> None:
    pod(world)
    spec = world.job(host=job(system=LIST)["host"])
    remote = KeepingRemote().reply("dpkg-query", 0, "ready poppler-utils uv\n")
    system_host.ensure(world.ctx(spec, "pod", remote=remote))
    said = capsys.readouterr()
    assert "installed on pod: poppler-utils uv" in said.out + said.err
    remote.reply("dpkg-query", 0, "ready\n")
    system_host.ensure(world.ctx(spec, "pod", remote=remote))
    said = capsys.readouterr()
    assert said.out + said.err == ""


@pytest.mark.parametrize(
    ("code", "answer"), [(4, "the login is not root and gcc is missing"), (255, ""), (0, "odd")]
)
def test_a_machine_that_cannot_give_them_refuses_the_job(
    world: World, capsys: Any, code: int, answer: str
) -> None:
    pod(world)
    remote = KeepingRemote().reply("dpkg-query", code, answer)
    c = world.ctx(world.job(host=job(system=LIST)["host"]), "pod", remote=remote)
    with pytest.raises(SystemExit):
        system_host.ensure(c)
    assert (answer or "no answer") in capsys.readouterr().err


def pod(world: World, kind: str = "ssh") -> None:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["pod"] = {"kind": kind, "ssh": "root@1.2.3.4", "root": "/w", "path": ["/bin"]}
    path.write_text(json.dumps(data))


def test_a_run_installs_before_it_uploads_and_refuses_when_it_cannot(
    world: World, capsys: Any
) -> None:
    pod(world)
    remote = KeepingRemote()
    for needle in ("nvidia-smi", "mkdir", "cat ", "/PID", "echo "):
        remote.reply(needle, 0, "")
    remote.reply("; true", 0).reply("echo up", 0, "up\ncard\n100\n").reply("/DONE", 1)
    remote.reply("nopid", 0, "@@nopid")
    remote.reply("runs/*/PID", 0, "@@0").reply("dpkg-query", 5, "apt-get failed: no network\n")
    c = world.ctx(world.job(host=job(system=LIST)["host"]), "pod", remote=remote)
    with pytest.raises(SystemExit):
        commands.run(c, skip_ladder="a fixture")
    assert "does not start on pod" in (err := capsys.readouterr().err) and "no network" in err
    assert remote.sent == {} and not any("PID; cat PID" in call for call in remote.calls)


def test_a_host_with_containers_is_left_alone(world: World) -> None:
    remote = KeepingRemote()
    system_host.ensure(world.ctx(world.job(host=job(system=LIST)["host"]), remote=remote))
    assert remote.calls == []


# --- a Mac ---------------------------------------------------------------------------------------


def a_mac(world: World, remote: FakeRemote, *names: str) -> Any:
    path = world.repo_root / "hosts.json"
    data = json.loads(path.read_text())
    data["hosts"]["mac"] = {"kind": "local", "root": str(world.repo_root / ".local" / "jobs")}
    path.write_text(json.dumps(data))
    name = f"m{len(names)}"
    spec = world.job(name, uploads=[], host=job(system=list(names))["host"])
    return world.ctx(spec, "mac", remote=remote)


def test_a_mac_is_checked_and_told_the_brew_command(world: World, capsys: Any) -> None:
    lacks = KeepingRemote().reply("pdftoppm", 0, "libomp\npoppler\nchecked\n")
    with pytest.raises(SystemExit):
        system_host.ensure(a_mac(world, lacks, *LIST))
    assert "`brew install libomp poppler`" in capsys.readouterr().err
    assert not any("brew install" in call for call in lacks.calls)
    ready = KeepingRemote().reply("pdftoppm", 0, "checked\n")
    system_host.ensure(a_mac(world, ready, *LIST, "gcc", "libc6-dev", "ca-certificates"))
    assert capsys.readouterr().err == ""


def test_a_name_a_mac_does_not_know_is_a_warning(world: World, capsys: Any) -> None:
    system_host.ensure(a_mac(world, KeepingRemote(), "libgl1", "gcc"))
    said = capsys.readouterr()
    assert "warning" in said.out + said.err and "libgl1" in said.out + said.err


# --- where and doctor ----------------------------------------------------------------------------


def test_a_converted_job_fits_every_kind_of_host() -> None:
    kinds: list[dict[str, Any]] = [
        {"kind": "slurm"}, {"kind": "colab"}, {"kind": "ssh"}, {"kind": "local"},
    ]  # fmt: skip
    hosts = [Host(str(k["kind"]), "u@h", "/r", ("/bin",), k) for k in kinds]
    before = [match(job(container={"build": "x"}), h).fits for h in hosts]
    after = [match(job(system=LIST), h) for h in hosts]
    assert before == [True, False, False, False] and all(m.fits for m in after)
    notes = [" ".join(m.notes) for m in after]
    assert notes[0] == notes[1] == "" and "root" in notes[2] and "checked" in notes[3]
    assert matching.facts(hosts[3]).containers is False


def test_a_containerfile_that_only_installs_is_replaced_by_its_list(tmp_path: Path) -> None:
    (tmp_path / "box").write_text(OURS)
    hosts = {"box": {}, "vm": {"kind": "colab"}}
    (said,) = portability.warnings(tmp_path, job(container={"build": "box"}), {}, hosts)
    assert '`"system": ["poppler-utils", "ca-certificates"]` in its place' in said


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("ubuntu:24.04", "ubuntu:26.04"),
        ("uv:0.13.7", "uv:0.12.0"),
        (" --no-install-recommends", ""),
        ("poppler-utils ca", "poppler-utils=1.2 ca"),
        ("&& rm -rf /var/lib/apt/lists/*", "&& curl -o /x https://x"),
        ("&& rm -rf /var/lib/apt/lists/*", "; pip install x"),
        ("COPY --from", "ENV A=1\nCOPY --from"),
        ("COPY --from", "COPY tool /usr/bin/\nCOPY --from"),
    ],
)
def test_a_containerfile_that_does_more_is_not_called_replaceable(old: str, new: str) -> None:
    assert old in OURS and system.replaces(OURS.replace(old, new, 1)) is None
