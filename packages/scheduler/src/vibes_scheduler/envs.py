"""Job environments by recipe (ticket 261218-scheduler-env-cache): the launcher's side.

A job naming `environment.recipe` gets its environment from the host's store,
`<root>/envs/<recipe>-<key>/`, built once under a lock and shared by every run and job on the host
with the same key, instead of a setup inside its run folder. On a host that forgets (Colab), a
Drive tier keeps a copy. The host-side work is `env_store.py`, staged as `vibes_env_store.py`;
this module makes the recipe digest, the driver's lines and the `clean` pass
(docs/scheduler.md#environments).
"""

from __future__ import annotations

import hashlib
import shlex
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from vibes_store import drive

from . import colab, env_host, env_store
from .log import say
from .portable import FLOCK
from .repo import Host, Repo
from .retention import parse_age
from .ssh import Remote, Session
from .transports import gdrive_target

HELPER = "vibes_env_host.py"  # the entry; it imports vibes_env_store.py beside it


def helper_files() -> dict[str, bytes]:
    """The host helper's three files by their staged names: beside the run (the driver) and under
    `<root>/envs/.tool` (`clean`). `vibes_drive.py` is `vibes_store.drive`, the one Drive module."""
    return {
        "vibes_drive.py": Path(drive.__file__).read_bytes(),
        "vibes_env_store.py": Path(env_store.__file__).read_bytes(),
        HELPER: Path(env_host.__file__).read_bytes(),
    }


def send_helper(sess: Session, folder: str) -> str:
    """Stage the helper in `folder` on the host; the entry's path."""
    q = shlex.quote
    for name, body in helper_files().items():
        sess.remote.send(f"mkdir -p {q(folder)} && cat > {q(folder + '/' + name)}", body)
    return f"{folder}/{HELPER}"


def recipe(job: dict[str, Any]) -> str | None:
    return (job.get("environment") or {}).get("recipe") or None


def problem(job: dict[str, Any], repo_root: Path) -> str | None:
    """Why a job's `environment.recipe` cannot run, or None. A recipe beside a container is fine:
    the environment is built inside the image and keyed by it (`Plan.image`)."""
    conf = job.get("environment") or {}
    name = conf.get("recipe")
    if not name:
        return "`environment.inputs` needs `environment.recipe`" if conf.get("inputs") else None
    if not isinstance(name, str) or not env_store.RECIPE.match(name):
        return f"environment.recipe {name!r}: a plain lower-case name (letters, digits, . _ -)"
    if conf.get("private_git"):
        return "environment.recipe with private_git is not supported yet (ticket phase 4)"
    inputs = conf.get("inputs") or []
    if not isinstance(inputs, list) or not all(isinstance(p, str) for p in inputs):
        return "environment.inputs: a list of repo-relative files"
    missing = [p for p in inputs if not (repo_root / p).is_file()]
    if missing:
        return f"environment.inputs not found in the repo: {', '.join(missing)}"
    return None


def recipe_digest(
    repo_root: Path, setup_script: str, inputs: list[str], wheels: list[str] | None = None
) -> str:
    """The launcher's half of the key: the setup script as written (before the host rewrite, so
    the run's name never enters it), every declared input file, by path and content, and the
    private packages' wheels (`wheels.Staged.key`: file names and locked commits), so a version
    bump builds a new environment. No wheels leaves the digest as it was."""
    h = hashlib.sha256(b"setup\0" + (repo_root / setup_script).read_bytes())
    for rel in sorted(set(inputs)):
        h.update(b"\0" + rel.encode() + b"\0" + (repo_root / rel).read_bytes())
    for line in sorted(wheels or []):
        h.update(b"\0wheel\0" + line.encode())
    return h.hexdigest()


@dataclass(frozen=True)
class Plan:
    """What the driver needs for one recipe job on one host."""

    recipe: str
    digest: str
    envs: str  # <root>/envs
    tier: str | None = None  # a mounted folder, or rclone:<remote>:<path>
    wait_for: str | None = None
    wait_s: float = 120
    keep: int = 2
    max_age_s: float = 14 * env_store.DAY
    budget_gib: float | None = None
    image: str | None = None  # the container the env is built and used in: part of its platform


def tier_of(repo: Repo, conf: Host) -> tuple[str | None, str | None]:
    """The host's Drive tier (`env_cache` in hosts.json) and the mount to wait for: `"gdrive"`
    is `<gdrive_mount>/projects/<repo>/cache/envs` (Colab), else `rclone:<remote>:projects/...`;
    an absolute path is a mounted folder; absent is no tier (a persistent host)."""
    raw = str(conf.raw.get("env_cache") or "").strip()
    if not raw:
        return None, None
    if raw == "gdrive":
        target = gdrive_target(repo, conf, "cache/envs")
        if target.mounted_path:
            return target.mounted_path, target.mount_root
        return f"rclone:{target.rclone_spec}", None
    return raw.rstrip("/"), None


def plan_for(
    repo: Repo,
    conf: Host,
    job: dict[str, Any],
    image: str | None = None,
    wheels: list[str] | None = None,
) -> Plan | None:
    """The recipe job's plan on this host; `image` is the container it runs in (`request`'s
    image reference: for a built image, its tag is the Containerfile's content hash); `wheels`
    the private packages' key lines (`wheels.Staged.key`)."""
    name = recipe(job)
    if not name:
        return None
    conf_env = job.get("environment") or {}
    tier, wait_for = tier_of(repo, conf)
    budget = conf.raw.get("env_cache_budget_gib")
    return Plan(
        recipe=name,
        digest=recipe_digest(
            repo.root, job["setup_script"], list(conf_env.get("inputs") or []), wheels
        ),
        envs=f"{conf.root}/envs",
        tier=tier,
        wait_for=wait_for,
        wait_s=float(conf.raw.get("env_cache_wait_s", 120)),
        keep=int(conf.raw.get("env_keep", 2)),
        max_age_s=parse_age(str(conf.raw.get("env_retention") or "14d")) * 60.0,
        budget_gib=float(budget) if budget is not None else None,
        image=image,
    )


def image_arg(plan: Plan) -> str:
    return f" --image {shlex.quote(plan.image)}" if plan.image else ""


def tier_args(plan: Plan) -> str:
    q = shlex.quote
    wait = f" --wait-for {q(plan.wait_for)}" if plan.wait_for else ""
    return (
        f"--tier {q(plan.tier or '')}{wait} --wait-s {plan.wait_s:g} --envs {q(plan.envs)}"
        + image_arg(plan)
    )


def driver_lines(plan: Plan, remote: str, build: str = "bash setup.sh") -> str:
    """The driver's environment step, in place of the run-folder setup: key the environment, take
    its lock, use it when `READY`, else restore it from the tier, else build it with `build`
    (`setup.sh`, or `driver.container_setup` to run it inside the job's image; `ENV_DIR` to build
    into) and save it; then hold the lock shared for the run, so `clean` never evicts an
    environment in use. Sets rc on failure; a failed build leaves nothing."""
    q = shlex.quote
    py = f"python3 {q(remote + '/' + HELPER)}"
    root = plan.envs.rsplit("/", 1)[0]
    tier = tier_args(plan) if plan.tier else ""
    restore = f'    {py} restore {tier} --name "$env_name"; tr=$?\n' if plan.tier else ""
    budget = f" --budget-gib {plan.budget_gib:g}" if plan.budget_gib else ""
    save = (
        f"""      if [ $tr = 1 ]; then
        {py} save {tier} --name "$env_name" && {py} evict-tier {tier} --name "$env_name" \\
          --keep {plan.keep} --max-age-s {plan.max_age_s:g}{budget} \\
          || echo "[driver] environment $env_name not saved to the Drive tier (see above)"
      else
        echo "[driver] WARNING: no Drive tier on this host: $env_name built, not saved"
      fi
"""
        if plan.tier
        else ""
    )
    return f"""rc=0; skip=; tr=3
{FLOCK}
mkdir -p {q(plan.envs)} || rc=1
export UV_CACHE_DIR="${{UV_CACHE_DIR:-{root}/cache/uv}}"
read -r env_name env_platform \\
  < <({py} name {q(plan.recipe)} {plan.digest} {q(remote)} {q(plan.envs)}{image_arg(plan)})
[ -n "$env_name" ] && [ -n "$env_platform" ] \\
  || {{ echo "[driver] cannot key the environment"; rc=1; }}
if [ $rc = 0 ]; then
  export ENV_DIR={q(plan.envs)}/"$env_name" ENV_PLATFORM="$env_platform"
  export UV_PROJECT_ENVIRONMENT="${{UV_PROJECT_ENVIRONMENT:-$ENV_DIR/venv}}"
  export UV_PYTHON_INSTALL_DIR="$ENV_DIR/python"
  echo "export ENV_DIR=$ENV_DIR" >> job.env
  exec 9>>"$ENV_DIR.lock"
  flock -x 9
  if [ -f "$ENV_DIR/READY" ]; then
    echo "[driver] environment $env_name ready ($env_platform): setup skipped"
  else
{restore}    if [ $tr != 0 ]; then
      echo "[driver] environment build $(date -u +%FT%TZ): $env_name ($env_platform)"
      rm -rf "$ENV_DIR" && mkdir -p "$ENV_DIR" && {build} || rc=$?
    fi
    if [ $tr != 0 ] && [ $rc = 0 ]; then
      printf 'recipe %s\\nplatform %s\\nbuilt_at %s\\n' {q(plan.recipe)} "$env_platform" \\
        "$(date -u +%FT%TZ)" > "$ENV_DIR/READY"
{save}    elif [ $rc != 0 ]; then
      rm -rf "$ENV_DIR"; echo "[driver] environment build failed ($rc): nothing kept"
    fi
  fi
  [ $rc = 0 ] && touch "$ENV_DIR.last_used"
  py=$UV_PROJECT_ENVIRONMENT/bin/python  # a link into the image is dangling here: -L
  if [ -L "$py" ] || [ -x "$py" ]; then
    export JOB_PYTHON="$py"; echo "export JOB_PYTHON=$py" >> job.env
  fi
  flock -s 9
  export UV_NO_SYNC=1
fi"""


def host_remote(repo: Repo, conf: Host) -> Remote:
    if conf.is_colab:
        return colab.ColabRemote(colab.session_name(repo.label, conf.name))
    return conf.remote()


def clean_envs(
    repo: Repo, host: str | None = None, remote: Remote | None = None, dry_run: bool = False
) -> int:
    """Evict environments on the host (and on its Drive tier, when it has one) by the keep rule:
    the newest `env_keep` (2) per recipe, nothing unused past `env_retention` (14d), the tier
    under `env_cache_budget_gib`; never one a live run holds or names."""
    conf = repo.host(host)
    probe = Session(repo.state, f"host-{conf.name}-envs", remote or host_remote(repo, conf))
    envs = f"{conf.root}/envs"
    helper = send_helper(probe, f"{envs}/.tool")
    keep = int(conf.raw.get("env_keep", 2))
    age = parse_age(str(conf.raw.get("env_retention") or "14d")) * 60
    flags = f"--keep {keep} --max-age-s {age}" + (" --dry-run" if dry_run else "")
    q = shlex.quote
    rc, out = probe.run(
        f"python3 {q(helper)} evict-host --envs {q(envs)} --runs {q(conf.root + '/runs')} {flags}",
        600,
    )
    for line in out.splitlines():
        say(line)
    if rc != 0:
        say(f"environment eviction failed on {conf.name} ({rc})")
        return rc
    tier, wait_for = tier_of(repo, conf)
    if tier:
        budget = conf.raw.get("env_cache_budget_gib")
        plan = Plan("", "", envs, tier, wait_for, 0, keep, age, None)
        extra = f" --budget-gib {float(budget):g}" if budget is not None else ""
        rc, out = probe.run(f"python3 {q(helper)} evict-tier {tier_args(plan)} {flags}{extra}", 600)
        for line in out.splitlines():
            say(line)
    return rc
