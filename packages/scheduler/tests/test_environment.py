"""Design goal (ticket S-2): private git dependencies build on a host with no GitHub credential by
forwarding the owner's ssh agent for the environment-build step only, as environment config that
is never written to the host's git config, with GitHub's host key pinned in the run folder."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest
from vibes_scheduler import commands, environment
from vibes_scheduler.ssh import Remote


def test_only_the_build_step_asks_for_agent_forwarding() -> None:
    r = Remote("u@h")
    assert "-A" not in r.argv("echo hi")
    assert r.argv("echo hi", forward_agent=True)[-3:] == ["-A", "u@h", "echo hi"][-3:]
    assert "-A" in r.argv("x", forward_agent=True) and r.argv("x")[-1] == "x"


def test_the_git_env_is_environment_config_with_a_pinned_host_key() -> None:
    text = environment.git_env("/run/known_hosts")
    assert "GIT_CONFIG_COUNT=1" in text and "GIT_CONFIG_KEY_0=url.git@github.com:.insteadOf" in text
    assert "GIT_CONFIG_VALUE_0=https://github.com/" in text
    assert "StrictHostKeyChecking=yes" in text and "UserKnownHostsFile=/run/known_hosts" in text
    assert "git config" not in text and "gitconfig" not in text  # nothing written to the host


@pytest.mark.skipif(not shutil.which("ssh-keygen"), reason="no ssh-keygen")
def test_the_pinned_github_host_key_matches_githubs_published_fingerprint(tmp_path: Path) -> None:
    key = tmp_path / "k"
    key.write_text(environment.GITHUB_HOST_KEY)
    out = subprocess.run(["ssh-keygen", "-lf", str(key)], capture_output=True, text=True).stdout
    assert environment.GITHUB_FINGERPRINT in out


def private_job(world, **env):  # type: ignore[no-untyped-def]
    (world.repo_root / "jobs" / "setup.sh").write_text(
        'env | grep "^GIT_" | sort > "$(dirname "$0")/setup-saw.txt"; true\n'
    )
    (world.repo_root / "jobs" / "run.sh").write_text(
        'env | grep "^GIT_" | sort > "$(dirname "$0")/run-saw.txt"\n'
        "mkdir -p /workspace/job/out/p && echo 0 > /workspace/job/out/p/DONE\n"
    )
    return world.job(environment={"private_git": True, **env})


def test_setup_runs_as_its_own_job_with_git_env_and_the_run_never_sees_it(  # type: ignore[no-untyped-def]
    world, monkeypatch
) -> None:
    monkeypatch.setattr(environment, "local_agent_has_keys", lambda: True)
    c = world.ctx(private_job(world))
    assert commands.run(c) == 0
    run_dir = world.host_root / "runs" / "t1"
    setup_saw = (run_dir / "setup-saw.txt").read_text()
    assert "GIT_CONFIG_VALUE_0=https://github.com/" in setup_saw and "GIT_SSH_COMMAND" in setup_saw
    run_saw = (run_dir / "run-saw.txt").read_text()  # the run has no git env
    assert "GIT_CONFIG" not in run_saw and "GIT_SSH_COMMAND" not in run_saw
    assert "github.com ssh-ed25519" in (run_dir / "build.known_hosts").read_text()
    assert (run_dir / "SETUP_OK").exists() and (run_dir / "BUILD_DONE").read_text().strip() == "0"


def test_a_built_environment_is_not_built_again(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(environment, "local_agent_has_keys", lambda: True)
    job = private_job(world)
    commands.run(world.ctx(job))
    capsys.readouterr()
    commands.run(world.ctx(job), rerun=True)
    assert "environment already built" in capsys.readouterr().out


def test_no_agent_key_stops_the_build_and_nothing_is_copied(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(environment, "local_agent_has_keys", lambda: False)
    with pytest.raises(SystemExit):
        commands.run(world.ctx(private_job(world)))
    err = capsys.readouterr().err
    assert "forwards your ssh agent" in err and "nothing is copied" in err
    assert not (world.host_root / "runs" / "t1" / "build.sh").exists()


def test_a_container_job_cannot_use_the_forwarded_build(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(environment, "local_agent_has_keys", lambda: True)
    job = world.job(
        environment={"private_git": True}, image="img:1", host={"gpus": 0, "container": True}
    )
    with pytest.raises(SystemExit):
        commands.run(world.ctx(job))
    assert "needs the host venv" in capsys.readouterr().err
