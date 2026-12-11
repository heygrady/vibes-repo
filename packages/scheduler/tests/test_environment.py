"""Design goal (ticket S-2): private git dependencies build on a host with no GitHub credential by
forwarding the owner's ssh agent for the environment-build step only, as environment config that
is never written to the host's git config, with GitHub's host key pinned in the run folder."""

from __future__ import annotations

import base64
import hashlib

from vibes_scheduler import environment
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


def test_the_pinned_github_host_key_matches_githubs_published_fingerprint() -> None:
    # OpenSSH's SHA256 fingerprint: the unpadded base64 of the sha256 of the key blob
    blob = base64.b64decode(environment.GITHUB_HOST_KEY.split()[2])
    digest = base64.b64encode(hashlib.sha256(blob).digest()).decode().rstrip("=")
    assert environment.GITHUB_FINGERPRINT == f"SHA256:{digest}"
