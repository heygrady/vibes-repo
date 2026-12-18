# Private git dependencies in the environment build (ticket S-2)

> **Deprecated (2026-12-18).** Name private packages in `environment.packages` beside a recipe
> instead: the launcher builds them as locked wheels on the Mac and uploads them with the job, on
> the 5090 with or without a container and on Colab ([scheduler.md](scheduler.md#private-packages)).
> `private_git` keeps working for existing jobs.

The host has no GitHub credential, so a lock that pins private git packages
(`git = "https://github.com/<owner>/<repo>.git?subdirectory=...&tag=..."`) cannot be cloned there.
tecmo-super-bowl shipped `git archive` source trees as an asset (a workaround that goes stale
whenever the lock moves a pin). The launcher forwards the owner's ssh agent for the build step
instead. No token, key or credential is copied to the host or stored on it.

## Declare it

```jsonc
"environment": { "private_git": true, "max_minutes": 60, "max_wait_minutes": 240 }
```

A job with this field and no current `SETUP_OK` (missing, or built from other dependency files: `driver.SETUP_KEY`) runs its `setup.sh` as **its own Slurm job**, before
the run is submitted: `ssh -A <host> 'sbatch --wait ... build.sh'`. Slurm hands the connection's
`SSH_AUTH_SOCK` to the job, and the single-node host reaches the socket while the connection
holds, so `git` inside setup authenticates with the key in the owner's own agent. On success the
build writes `SETUP_OK`, so the run's driver skips setup. The step is a queued job like any other (it waits behind the others for up to `max_wait_minutes`, default 240, with the connection held open)
(one GPU job at a time still holds), and later steps never see the agent.

## What the build script sets (`environment.git_env`)

```sh
export GIT_TERMINAL_PROMPT=0
export GIT_CONFIG_COUNT=1
export GIT_CONFIG_KEY_0=url.git@github.com:.insteadOf
export GIT_CONFIG_VALUE_0=https://github.com/
export GIT_SSH_COMMAND='ssh -o BatchMode=yes -o UserKnownHostsFile=<run>/build.known_hosts -o StrictHostKeyChecking=yes'
```

- The `https://` to `git@github.com:` rewrite is **environment config for that script**: never
  `git config`, never `~/.gitconfig`. `uv` runs the git CLI for git sources, so the lock's https
  URLs are fetched over ssh without editing the lock.
- GitHub's published ed25519 host key is written to `build.known_hosts` in the run folder and
  checked strictly, so the host's `~/.ssh/known_hosts` is untouched and there is no
  trust-on-first-use. A test checks the key against GitHub's published fingerprint.
- Only GitHub is wired. Another forge is a new declared option, not a silent fork.

## Refusals (each names the fix)

- the owner's agent holds no key (`ssh-add -l`): start it and add the GitHub key;
- the job runs in a container: a container runs setup every time and has no agent socket; bake the
  dependency into a Containerfile image instead;
- the build job fails: the last 15 lines of `build.log` are printed.

## Measured on the owner's host, 2026-11-16 (read only)

Through the launcher's own ssh target (WSL2 Ubuntu on a Windows box over Tailscale, `git` 2.53,
`uv` 0.13): with `-A` the host sees the two agent keys (`ssh-add -l`); `ssh -T git@github.com`
answers "Hi <owner>! You've successfully authenticated"; `git ls-remote --tags` of a private
pinned repo returns the pinned tag's commit; the same checks pass inside a `sbatch --wait` job;
`uv pip compile` of a private git requirement resolves it with this environment config and, as a
negative control without it, fails with "could not read Username for 'https://github.com'". The
host's `git config --global` stayed empty. The source-archive route is therefore not kept.
