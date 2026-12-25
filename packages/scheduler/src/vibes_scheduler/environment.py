"""The environment-build step, with private git dependencies (ticket S-2).

The host has no GitHub credential, so a lock that pins private git packages cannot be cloned
there. A job that declares `"environment": {"private_git": true}` gets its setup run as a
separate Slurm job (`sbatch --wait`) over an ssh connection made with `-A` (agent forwarding),
before the run is submitted. Slurm hands the connection's `SSH_AUTH_SOCK` to the job, so `git`
inside setup authenticates with the key in the owner's own agent, which never leaves the Mac.
On a detached host (`colab`, `ssh`: no Slurm) build.sh runs in that `ssh -A` session itself, under
`timeout`.

Nothing is stored on the host: git's rewrite of `https://github.com/` to `git@github.com:` is
`GIT_CONFIG_COUNT` environment config for that one script (never `git config`, never a file in
`~/.gitconfig`), and GitHub's published host key sits in a known-hosts file in the run folder, so
`~/.ssh/known_hosts` is untouched too. Later steps (the run) get none of it. Measured 2026-11-16
on the owner's host: `ssh -T git@github.com` and `git ls-remote` of a private pinned repo answer
through a Slurm job; the same `uv` git fetch without this step fails on a username prompt.
"""

from __future__ import annotations

import shlex
from typing import Any

from . import processes
from .driver import COLAB_NVML, SETUP_KEY, sbatch_args
from .log import die, say

# GitHub's published ed25519 host key (docs.github.com, "GitHub's SSH key fingerprints").
GITHUB_HOST_KEY = (
    "github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl\n"
)
GITHUB_FINGERPRINT = "SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU"
DEFAULT_BUILD_MINUTES = 60
DEFAULT_WAIT_MINUTES = 240  # the build job queues behind the others: the connection outlasts it


def wants_private_git(job: dict[str, Any]) -> bool:
    return bool((job.get("environment") or {}).get("private_git"))


def git_env(known_hosts: str) -> str:
    """Shell lines (sourced by the build script only) that let git reach private GitHub repos
    through the forwarded agent, over ssh, with the host key pinned, and prompt for nothing."""
    ssh = f"ssh -o BatchMode=yes -o UserKnownHostsFile={known_hosts} -o StrictHostKeyChecking=yes"
    return (
        "export GIT_TERMINAL_PROMPT=0\n"
        "export GIT_CONFIG_COUNT=1\n"
        "export GIT_CONFIG_KEY_0=url.git@github.com:.insteadOf\n"
        "export GIT_CONFIG_VALUE_0=https://github.com/\n"
        f"export GIT_SSH_COMMAND={shlex.quote(ssh)}\n"
    )


def build_script(remote: str, path: list[str], colab_gpu: bool = False) -> str:
    """The setup-only batch script: job env, then the git env, then `setup.sh`; `SETUP_OK` on
    success (so the run's driver skips setup) and `BUILD_DONE` holding the exit code."""
    return f"""#!/bin/bash
cd {remote}
exec >> build.log 2>&1
set -a; . ./job.env; set +a
export PATH={":".join(path)}:$PATH
{COLAB_NVML if colab_gpu else ""}. ./build.git.env
{SETUP_KEY} || exit_key=1
[ -z "${{exit_key:-}}" ] || {{ echo 1 > BUILD_DONE.tmp; mv BUILD_DONE.tmp BUILD_DONE; exit 1; }}
echo "[build] setup $(date -u +%FT%TZ), agent ${{SSH_AUTH_SOCK:+forwarded}}, key $setup_key"
bash setup.sh && echo "$setup_key" > SETUP_OK
rc=$?
echo $rc > BUILD_DONE.tmp; mv BUILD_DONE.tmp BUILD_DONE
exit $rc
"""


def local_agent_has_keys() -> bool:
    """True when the owner's ssh agent answers and holds at least one key (`ssh-add -l`)."""
    try:
        return processes.runner.run(["ssh-add", "-l"], capture_output=True).returncode == 0
    except FileNotFoundError:
        return False


def setup_current(c: Any) -> bool:
    """Whether the run folder's `SETUP_OK` holds the key of its current setup.sh and uploaded
    dependency files (`driver.SETUP_KEY`): a changed lock means build again."""
    rc, _ = c.sh(
        f'cd {c.remote} && {SETUP_KEY} && [ "$(cat SETUP_OK 2>/dev/null)" = "$setup_key" ]', 60
    )
    return rc == 0


def build_environment(c: Any, req: dict[str, Any], hours: float) -> None:
    """Run the job's setup as its own Slurm job over `ssh -A`, unless it is already done.
    `c` is the host context (`vibes_scheduler.host.Ctx`)."""
    if setup_current(c):
        say(f"{c.name}: environment already built on {c.host} (SETUP_OK, same dependencies)")
        return
    if req["container"]:
        die(
            f"{c.name}: `environment.private_git` needs the host venv; a container runs setup "
            "every time, with no agent socket. Build the image from a Containerfile instead"
        )
    if not local_agent_has_keys():
        die(
            f"{c.name}: `environment.private_git` forwards your ssh agent, and it holds no key "
            "(`ssh-add -l`). Start the agent and add the GitHub key; nothing is copied to the host"
        )
    sess = c.sess
    known = f"{c.remote}/build.known_hosts"
    sess.remote.send(f"cat > {shlex.quote(known)}", GITHUB_HOST_KEY.encode())
    sess.remote.send(f"cat > {c.remote}/build.git.env", git_env(known).encode())
    sess.remote.send(
        f"cat > {c.remote}/build.sh",
        build_script(c.remote, list(c.conf.path), c.conf.is_colab and bool(req["gpus"])).encode(),
    )
    conf = c.job.get("environment") or {}
    minutes = int(conf.get("max_minutes", DEFAULT_BUILD_MINUTES))
    wait = int(conf.get("max_wait_minutes", DEFAULT_WAIT_MINUTES))
    if c.conf.is_detached:  # no Slurm: build.sh runs in the ssh session itself
        cmd = f"timeout {minutes * 60}s bash {shlex.quote(c.remote + '/build.sh')}"
        say(f"{c.name}: building the environment on {c.host} (agent forwarded, <= {minutes} min)")
    else:
        args = sbatch_args(f"{c.name}-env", c.remote, {**req, "time_minutes": minutes}, 0)
        args = [a for a in args if not a.endswith("driver.sh")]
        args = [a.replace("slurm.out", "build-slurm.out") for a in args]
        cmd = shlex.join([*args[:2], "--wait", *args[2:], f"{c.remote}/build.sh"])
        say(
            f"{c.name}: building the environment as its own Slurm job "
            f"(agent forwarded, <= {minutes} min)"
        )
    rc, out = sess.remote.run(
        f"export PATH={':'.join(c.conf.path)}:$PATH; cd {c.remote} && touch build.log && {cmd}",
        timeout=(minutes + wait) * 60 + 300,
        forward_agent=True,
    )
    if rc != 0 or not setup_current(c):
        _, tail = c.sh(f"tail -n 15 {c.remote}/build.log 2>/dev/null", 30)
        die(f"{c.name}: the environment build failed (ssh {rc}); build.log:\n{tail.strip()}")
    say(f"{c.name}: environment built")
