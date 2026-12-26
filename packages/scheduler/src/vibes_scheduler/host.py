"""One job on one host: the context, the preflight rules and the submit.

`Ctx` is what every command works with: the repo, the host entry, the job file (substituted and
path-rewritten for the host), the run folder `<root>/runs/<name>` and the state file.
`submit` stages the job's files over ssh and queues the driver with `sbatch`.
"""

from __future__ import annotations

import json
import os
import shlex
from pathlib import Path
from typing import Any

from . import (
    asset_drive,
    colab,
    drive_spec,
    envs,
    job_lib,
    local_host,
    matching,
    portable,
    queue_spec,
    quota,
    serve,
    spec,
    system_host,
    wheels,
)
from .control import control_for
from .driver import (
    container_setup,
    driver,
    localize_script,
    render_job_env,
    request,
    rewrite,
)
from .environment import build_environment, wants_private_git
from .health import ghost_message, ghost_scan
from .log import die, say
from .pull import drops_weights, write_asset_record
from .repo import Host, Repo
from .ssh import Remote, Session
from .transfer import expand_paths
from .transports import resolve_tailscale_asset
from .trust import prior_keys, trust_key
from .values import numbers, require_resolved, subst
from .watch import BASELINE, MODE_FILE, POINTER, watch_for
from .workspace import expand_upload

# Where Slurm's cgroup v2 plugin puts each job (a glob: the scope is named per host).
CGROUP_JOBS = "/sys/fs/cgroup/system.slice/*slurmstepd.scope"


class Ctx:
    def __init__(
        self,
        repo: Repo,
        job_file: Path,
        host: str | None = None,
        values: dict[str, str] | None = None,
        remote: Remote | None = None,
        mode: str = "full",
    ) -> None:
        self.repo = repo
        self.conf: Host = repo.host(host)
        self.host = self.conf.name
        self.control = control_for(self.conf)
        self.mode, self.job_file = mode, job_file
        whole = subst(json.loads(job_file.read_text()), values or {})
        try:
            raw = numbers(spec.apply_mode(whole, mode))
        except ValueError as e:
            die(f"{job_file.name}: {e}")
        require_resolved(raw, str(job_file))
        self.trust_key = trust_key(repo.root, job_file, whole)
        self.prior_keys = prior_keys(repo.root, job_file, whole)
        self.baseline: Path | None = None  # the burn-in envelope a full run is judged against
        self.inherits: str | None = None  # the proven key this one's scripts were edited from
        self.name: str = raw["name"]
        self.root = self.conf.root
        self.written: dict[str, Any] = raw  # the spec before its paths become this host's
        self.job: dict[str, Any] = rewrite(raw, self.root, self.name)
        # a `workspace` upload becomes plain `paths` once, so every step reads the same list
        try:
            self.job["uploads"] = [
                expand_upload(repo.root, up, repo.workspace_data_file)
                for up in self.job.get("uploads", [])
            ]
        except (ValueError, OSError) as e:
            die(f"{self.name}: {e}")
        if self.conf.is_local:  # every command, `clean` too: nothing outside the run root
            unsafe = local_host.job_problem(self.job, self.root)
            if unsafe:
                die(f"{self.name}: {unsafe}")
        self.remote = f"{self.root}/runs/{self.name}"
        self.job["drop_weights"] = drops_weights(self.job, mode, self.remote)
        self.colab_session: str | None = (
            (os.environ.get("VIBES_COLAB_SESSION") or colab.session_name(repo.label, self.host))
            if self.conf.is_colab
            else None
        )
        default_remote: Remote = (
            colab.ColabRemote(self.colab_session) if self.colab_session else self.conf.remote()
        )
        self.sess = Session(repo.state, f"host-{self.host}-{self.name}", remote or default_remote)
        self.sess.data["ssh_target"] = self.conf.ssh
        self.sess.data["host"] = self.host
        if self.colab_session:
            self.sess.data["colab_session"] = self.colab_session
        self.local_root = repo.download_root(self.job)
        self.wheels: wheels.Staged | None = None  # the private packages, staged by `stage_wheels`

    @property
    def asset_home(self) -> str | None:
        if self.conf.assets_home:
            return self.conf.assets_home
        if not self.repo.assets_file:
            return None
        return self.conf.asset_home(json.loads(self.repo.assets_file.read_text())["home"])

    def resolved_asset_env(self) -> dict[str, str]:
        """`$ASSET_<NAME>` -> host path, preferring `tailscale-volume` direct mount when the host
        mounts one and the asset does not opt into `hot_copy: true`."""
        home = self.asset_home
        if not home or not self.job.get("assets"):
            return {}
        reg_assets = (
            json.loads(self.repo.assets_file.read_text()).get("assets", {})
            if self.repo.assets_file and self.repo.assets_file.is_file()
            else {}
        )
        out: dict[str, str] = {}
        for name, version in sorted((self.job.get("assets") or {}).items()):
            path, _ = resolve_tailscale_asset(
                self.conf, self.repo.label, name, version, reg_assets.get(name, {}), home
            )
            out[spec.env_name(name)] = path
        return out

    def resolved_asset_check(self) -> str:
        """Shell snippet printing `missing <name>@<version>` for any unverified replica or missing
        `tailscale-volume` asset directory."""
        home = self.asset_home
        if not home or not self.job.get("assets"):
            return "true"
        reg_assets = (
            json.loads(self.repo.assets_file.read_text()).get("assets", {})
            if self.repo.assets_file and self.repo.assets_file.is_file()
            else {}
        )
        parts: list[str] = []
        for name, version in sorted((self.job.get("assets") or {}).items()):
            path, is_direct = resolve_tailscale_asset(
                self.conf, self.repo.label, name, version, reg_assets.get(name, {}), home
            )
            check = (
                f"test -d {shlex.quote(path)}"
                if is_direct
                else f"test -f {shlex.quote(f'{path}/VERIFIED')}"
            )
            parts.append(f"{check} || echo missing {name}@{version}")
        return "; ".join(parts) or "true"

    def sh(self, command: str, timeout: float = 60) -> tuple[int, str]:
        path = ":".join(self.conf.path)
        return self.sess.run(f"export PATH={path}:$PATH; {command}", timeout)

    def slurm_state(self) -> str | None:
        """The queue state of this run's Slurm job: '' when it is not queued (no job id, or squeue
        does not list it), None when the host could not be read (ssh failed). A failed read is
        never "not queued": the follower would fail a running job (2026-11-20, Slurm 1019)."""
        return self.control.state(self)

    def slurm_ended(self) -> bool | None:
        """Slurm's accounting on this run's job: True when it has ended, False while it is still
        active, None when accounting cannot say (no record yet, sacct missing, ssh failed)."""
        return self.control.ended(self)

    def ghost(self) -> str | None:
        """The warning when this run's Slurm job is listed RUNNING but started before the host's
        last boot (a ghost: nothing of it can be alive); None when it is not, or unreadable."""
        if self.conf.is_detached:
            return None
        rc, out = self.sh(
            f"j=$(cat {self.remote}/SLURM_JOB 2>/dev/null) || exit 3; {ghost_scan('-j $j')}", 30
        )
        words = out.split()
        if rc != 0 or len(words) < 3 or words[0] != "ghost":
            return None
        return ghost_message(words[1], words[2])

    def health(self) -> dict[str, int] | None:
        """The running job's cgroup memory in bytes (``mem``, ``peak``, ``max``: 0 when
        unlimited, ``swap``) and ``idle``, the seconds since run.log last grew; None when the
        host could not be read or the job has no cgroup yet (always, with no Slurm)."""
        if self.conf.is_detached:
            return None
        rc, out = self.sh(
            f"j=$(cat {self.remote}/SLURM_JOB 2>/dev/null) || exit 3; "
            f'd=$(ls -d {CGROUP_JOBS}/job_$j 2>/dev/null | head -1); [ -n "$d" ] || exit 3; '
            'r() { cat "$d/$1" 2>/dev/null || echo 0; }; '
            "echo mem $(r memory.current) peak $(r memory.peak) max $(r memory.max) "
            "swap $(r memory.swap.current) idle $(( $(date +%s) - "
            f"$(stat -c %Y {self.remote}/run.log 2>/dev/null || date +%s) ))",
            30,
        )
        words = out.split()
        if rc != 0 or len(words) != 10:
            return None
        pairs = dict(zip(words[::2], words[1::2], strict=True))
        health = {k: int(v) if v.lstrip("-").isdigit() else 0 for k, v in pairs.items()}
        # The two clock reads (date, then run.log's mtime or a second date where BSD stat lacks
        # -c) can straddle a second: idle is never negative.
        health["idle"] = max(0, health["idle"])
        return health

    def record(self) -> None:
        """Tag the pull folder for the storage policy, when the repo declares one."""
        if self.repo.pull_record:
            write_asset_record(
                self.repo.pull_record, self.repo.root, self.repo.label, self.local_root,
                {**self.job, "name": self.name},
            )  # fmt: skip


def probe(c: Ctx) -> None:
    if c.conf.is_local:
        probe_local(c)
        return
    rc, out = c.sh(
        "echo up; nvidia-smi --query-gpu=name,memory.used,memory.total --format=csv,noheader; "
        f"mkdir -p {c.root}/runs {c.root}/shared && {portable.free_gib(c.root)}",
        timeout=30,
    )
    if rc != 0 or not out.startswith("up"):
        die(
            f"host {c.host} ({c.conf.ssh}) does not answer over ssh. Check the network (the "
            "machine may be asleep or offline) or ask the owner"
        )
    lines = out.splitlines()
    avail_text = lines[-1].strip()
    say(f"host {c.host}: gpu {lines[1].strip()}; {avail_text} free under {c.root}")
    avail_digits = avail_text.rstrip("G").strip()
    if avail_digits.isdigit():
        avail_gib = float(avail_digits)
        floor = c.conf.min_free_gib
        needed = float((c.job.get("plan") or {}).get("disk_gib") or 0)
        if floor is not None and avail_gib < floor:
            die(
                f"host {c.host} has {avail_gib:.0f} GiB free, below min_free_gib={floor:.0f} GiB: "
                "run `vibes-scheduler clean --older-than 7d --uv-cache` or `assets prune` first"
            )
        if needed and avail_gib < needed:
            die(f"host {c.host} has {avail_gib:.0f} GiB free, below job plan.disk_gib={needed:.0f}")


def probe_local(c: Ctx) -> None:
    """This machine: nothing to reach; make the run root. `check_free` reads what is free."""
    local_host.claim_root(Path(c.root))
    c.sh(f"mkdir -p {c.root}/runs {c.root}/shared", 30)


def check_free(c: Ctx) -> None:
    """A `local` host is also somebody's desk: the job must fit what is free right now."""
    if not c.conf.is_local:
        return
    root = Path(c.root)
    here = local_host.already_here(c.job, root, Path(c.conf.drive_cache))
    problems = local_host.launch_problems(c.job, local_host.read_free(root), c.conf.raw, here)
    if problems:
        die(f"{c.name} does not start on {c.host} now: {'; '.join(problems)}")


def preflight(c: Ctx, connected: bool = True) -> None:
    """The job-file rules (docs/spec.md): not held, checkpointed or declared, plan stated,
    it fits the host, assets verified. Not CONNECTED: only what the files here can say, for a
    machine that costs money from the first minute (pods.py)."""
    matching.gate(c, tell=True)
    problem = (
        spec.held(c.job)
        or spec.checkpoint_problem(c.job)
        or spec.telemetry_problem(c.job)
        or spec.plan_command_problem(c.job)
        or spec.ladder_problem(c.job)
        or serve.problem(c.job)
        or envs.problem(c.job, c.repo.root)
        or wheels.problem(c.job, c.repo.root)
        or queue_spec.problem(c.job, c.conf)
        or drive_spec.problem(c.job, c.conf)
    )
    if problem:
        die(f"{c.name}: {problem}")
    warning = spec.end_only_warning(c.job)
    if warning:
        say(f"{c.name}: {warning}")
    if spec.telemetry_mode(c.job) == "sample" and not c.conf.host_core:
        say(f"{c.name}: warning: host {c.host} names no host_core; the run is not sampled")
    gaps = spec.plan_problems(c.job)
    if gaps and c.repo.require_plan:
        die(f"{c.name}: the resource plan is incomplete, missing {', '.join(gaps)} (docs/spec.md)")
    if gaps:
        say(f"{c.name}: warning: resource plan fields not stated: {', '.join(gaps)}")
    relayed = drive_spec.relayed(c.job, c.conf)
    if relayed and c.repo.require_drive:
        die(f"{c.name}: {relayed}")
    if relayed:
        say(f"{c.name}: warning: {relayed}")
    texts = {
        str(c.job[key]): (c.repo.root / c.job[key]).read_text()
        for key in ("setup_script", "run_script")
        if c.job.get(key) and (c.repo.root / c.job[key]).is_file()
    }
    broken = spec.script_problems(c.job, texts)
    if broken:
        die(f"{c.name}: {'; '.join(broken)}")
    tight = spec.headroom_problem(c.job)
    if tight and not (c.job.get("plan") or {}).get("tight"):
        die(f"{c.name}: {tight}")
    if tight:
        say(f"{c.name}: warning, declared tight: {c.job['plan']['tight']} ({tight.split(':')[0]})")
    home = c.asset_home
    if c.job.get("assets") and not home:
        die(f"{c.name}: the job names assets but scheduler.json has no `assets` registry")
    check_uploads(c)
    if not connected:
        return
    check_free(c)
    if home:
        _, missing = c.sh(c.resolved_asset_check(), 30)
        if missing.strip():
            names = [line.split()[1] for line in missing.splitlines()]
            left = asset_drive.fetch_missing(c.repo, c.host, c.sess.remote, names)
            if left:
                die(
                    f"{c.host} has no verified replica of {', '.join(left)}, and Drive has none "
                    "to fetch: `vibes-scheduler assets publish` it from a host that holds it, or "
                    "`assets push` it from here"
                )
    quota.gate(c.repo, c.conf, c.mode, c.sess.remote)


def check_uploads(c: Ctx) -> None:
    """Every declared upload exists locally, before anything is sent (no half upload, and the
    first missing path is named, not one per failed run)."""
    for up in c.job["uploads"]:
        try:
            expand_paths(
                c.repo.root / up.get("root", "."),
                up["paths"],
                up.get("exclude", []),
                up.get("optional", []),
            )
        except ValueError as e:
            die(f"{c.name}: {e}")


def stage_wheels(c: Ctx) -> None:
    """Build the job's private packages as wheels on the Mac (`environment.packages`, wheels.py)
    and add them to its uploads, before anything is sent."""
    c.wheels = wheels.stage(c.repo.root, c.repo.state, c.name, wheels.declared(c.job))
    if c.wheels:
        c.job["uploads"] = [*c.job["uploads"], c.wheels.upload(c.remote)]


def check_requires(c: Ctx) -> None:
    """After the uploads and before the submit: every host path in `requires` exists, with the
    job's asset env names expanded (`$ASSET_CORPUS/x`). All missing paths are named at once."""
    if not c.job.get("requires"):
        return
    env = c.resolved_asset_env() if c.asset_home else {}
    exports = "".join(
        f"export {k}={shlex.quote(v)}; " for k, v in {**c.job.get("env", {}), **env}.items()
    )
    _, missing = c.sh(exports + spec.requires_check(c.job), 60)
    if missing.strip():
        names = ", ".join(m.split(" ", 1)[1] for m in missing.splitlines())
        die(f"{c.name}: the host lacks {names} (declared in `requires`; upload or register them)")


def localize_uploads(c: Ctx) -> None:
    """Uploaded shell scripts get the same path rewrite as setup.sh and run.sh, so one script
    calling another finds the host's folders."""
    if not c.job["uploads"]:
        return  # `find` with no folder would walk the login's home
    dests = " ".join(shlex.quote(s["dest"]) for s in c.job["uploads"])
    perl = localize_script(c.remote, c.root)
    c.sh(f"find {dests} -name '*.sh' -type f -exec perl -pi -e {shlex.quote(perl)} {{}} +", 120)


def stage_files(c: Ctx, req: dict[str, Any], hours: float) -> None:
    """job.env, setup.sh, run.sh, the Containerfile when built, and driver.sh."""
    localize_uploads(c)
    env = {
        **c.conf.host_env,
        **spec.thread_caps(c.job, int(req["cpus"])),
        **matching.job_env(c.job, c.conf, c.remote, req),
        **c.job.get("env", {}),
    }
    if c.wheels:  # setup's `uv pip install <name>` finds the shipped wheel, at the locked version
        env.update(c.wheels.env(c.remote))
    if c.asset_home:
        env.update(c.resolved_asset_env())
    queue = queue_spec.QueueSpec.of(c.job)  # run.sh counts what is left, then runs the job's step
    if queue:
        env.update(queue_spec.env_for(queue, c.conf, c.repo.label, c.name, c.remote, hours))
    on_drive = bool(c.job.get("drive"))  # run.sh fetches, runs the job's step, files its parts
    if on_drive:
        env.update(drive_spec.env_for(c.job, c.repo, c.conf, c.remote, c.mode))
    send = c.sess.remote.send
    scratch = f"{c.remote}/{matching.SCRATCH}"
    send(f"mkdir -p {scratch} && cat > {c.remote}/job.env", render_job_env(env).encode())
    send(f"cat > {c.remote}/{job_lib.FILE}", job_lib.SCRIPT.encode())
    server = serve.is_server(c.job)  # its run script is server.sh, under serve.py's wrapper
    run_name = serve.SERVER_SCRIPT if server else queue_spec.JOB_RUN if queue else "run.sh"
    if on_drive:
        run_name = drive_spec.JOB_RUN
    for local, name in ((c.job["setup_script"], "setup.sh"), (c.job["run_script"], run_name)):
        body = rewrite((c.repo.root / local).read_text(), c.root, c.name)
        send(f"cat > {c.remote}/{name}", body.encode())
    if server:
        send(f"cat > {c.remote}/run.sh", serve.wrapper(c.job, c.mode).encode())
    if on_drive:
        drive_spec.stage(send, c.remote)
    if queue:
        for command, body in queue_spec.stage_commands(c.remote):
            send(command, body)
    send(f"cat > {c.remote}/{spec.OUTPUTS_FILE}", spec.outputs_declaration(c.job).encode())
    # a burn-in's bound ends it cleanly; so does a server's (it serves until stopped or the bound)
    timebox = c.mode == "burnin" or server
    watch = watch_for(c.job, c.remote, c.conf.host_core, timebox=timebox)
    if watch.telemetry != "off":  # `status` finds a running job's telemetry through it
        send(f"cat > {c.remote}/{POINTER}", f"{watch.telemetry_dir}\n".encode())
    send(f"cat > {c.remote}/{MODE_FILE}", f"{c.mode}\n".encode())  # `status` shows it
    send(f"cat > {c.remote}/{BASELINE}", c.baseline.read_bytes() if c.baseline else b"")
    if req["build"]:
        send(f"cat > {c.remote}/Containerfile", req["build"])
    image = req["container"] or None
    assets = c.asset_home if c.job.get("assets") else None
    # a recipe beside a container is built and used inside the image, keyed by it (Colab as before)
    key = c.wheels.key if c.wheels else None
    # no container runtime on a detached host: the recipe is built in the host's store
    plan = envs.plan_for(c.repo, c.conf, c.job, None if c.conf.is_detached else image, key)
    lines = None
    if plan:  # the host's environment store, not a setup in the run folder
        envs.send_helper(c.sess, c.remote)
        lines = envs.driver_lines(
            plan,
            c.remote,
            container_setup(plan.image, c.root, c.remote, assets, plan.envs)
            if plan.image
            else "bash setup.sh",
        )
    text = driver(
        c.remote, c.root, list(c.conf.path), hours, image, bool(req["build"]), assets, watch,
        lines, plan.envs if plan else None, drive_spec.JOB_RUN if on_drive else None,
        colab_gpu=c.conf.is_colab and bool(req["gpus"]),
    )  # fmt: skip
    send(f"cat > {c.remote}/driver.sh", text.encode())


def submit(c: Ctx, nice: int = 0) -> None:
    req = request(c.job, c.repo.root, c.repo.label, system_host.in_an_image(c.conf))
    hours = float(c.job.get("max_hours", 12))
    stage_files(c, req, hours)
    if wants_private_git(c.job):
        build_environment(c, req, hours)
    c.control.launch(c, req, hours, nice)
