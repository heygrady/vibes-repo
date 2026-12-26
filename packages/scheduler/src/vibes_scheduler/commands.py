"""The commands that change a run: `run` (submit or reattach, follow, collect), `stop`, `clean`.

Each takes a `Ctx` and returns an exit code; the CLI exits with it. Leaving `run` (Ctrl-C, sleep,
lost network) never stops the job on the host: rerun the same command to reattach. Following is
follow.py, bringing results home collect.py, reading a spec spec_doctor.py.
"""

from __future__ import annotations

import shlex
import time

from . import colab, detached, drive_spec, holds, matching, pods, spec, system_host, trust
from .collect import pull, pull_all
from .follow import SESSION_LOST, Watchdog, follow
from .host import Ctx, check_requires, preflight, probe, stage_wheels, submit
from .log import die, say
from .pull import held_locally, host_manifest, pulled_on_host
from .transfer import upload

FILING_S = 120  # how long `stop --release` waits for a stopped job to end


def set_aside(c: Ctx) -> None:
    """--rerun: earlier outputs move aside on both ends, so the new run writes and pulls fresh."""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    if c.job.get("outputs_dir"):
        out = shlex.quote(c.job["outputs_dir"])
        c.sh(f"test -d {out} && mv {out} {out}.before-{stamp}; true", 60)
    c.sh(f"rm -f {c.remote}/DONE; true", 60)
    for name in c.sess.get("synced", []):
        if (c.local_root / name).exists():
            (c.local_root / name).rename(c.local_root / f"{name}.before-{stamp}")
    c.sess["synced"] = []
    c.sess["pulled_pages"] = []
    say(f"earlier outputs set aside as *.before-{stamp}; setup stays done")


def forget_pulls(c: Ctx) -> None:
    """A fresh submit starts a new run under the same name (a smoke run, a folder cleared by
    hand): the old run's pull record would skip the new run's pages, so it is dropped. `--resume`
    keeps it, its outputs stay on both ends; the pullers re-verify by sha256 either way."""
    if c.sess.get("pulled_pages") or c.sess.get("synced"):
        c.sess["pulled_pages"] = []
        c.sess["synced"] = []
        say(f"{c.name}: fresh submit; the earlier run's pull record is cleared")


def resume(c: Ctx) -> None:
    """--resume: clear the done marker and run again over the outputs already written."""
    problem = spec.resume_problem(c.job)
    if problem:
        die(problem)
    c.sh(f"rm -f {c.remote}/DONE", 30)
    say(f"{c.name}: resuming over its finished parts (outputs kept on both ends)")


def signal_yield(c: Ctx) -> None:
    """A running background chunk steps aside when another job is submitted (`yield`)."""
    sig = c.repo.yield_signal
    if c.conf.is_colab or not sig or c.name.startswith(sig.prefix):
        return
    flag = f"touch {c.root}/{sig.shared}/{sig.signal} || true"
    if c.conf.is_detached:  # no Slurm queue: the live run folders say what runs
        if any(n.startswith(sig.prefix) for n in detached.live_runs(c) or []):
            c.sh(flag, 30)
        return
    c.sh(f"squeue -h -t R -o %j | grep -q '^{sig.prefix}' && {flag}", 30)


def run(
    c: Ctx, rerun: bool = False, do_resume: bool = False, nice: int | None = None,
    no_follow: bool = False, skip_ladder: str | None = None, keep_session: bool = False,
    watchdog: Watchdog | None = None, book: float | None = None,
) -> int:  # fmt: skip
    """Run the job on its host. A `runpod` host is rented first and given back after (pods.py)."""
    if not c.conf.is_runpod:
        return run_here(c, rerun, do_resume, nice, no_follow, skip_ladder, keep_session, watchdog)
    pods.ready(c, book, skip_ladder, again=rerun or do_resume)
    code: int | None = None
    try:
        code = run_here(
            c, rerun, do_resume, nice, no_follow, skip_ladder, watchdog=watchdog or pods.PodWatch(c)
        )
    finally:
        ended = pods.settle(c, code, keep_session)
    return code or (0 if ended else 1)


def run_here(
    c: Ctx, rerun: bool = False, do_resume: bool = False, nice: int | None = None,
    no_follow: bool = False, skip_ladder: str | None = None, keep_session: bool = False,
    watchdog: Watchdog | None = None,
) -> int:  # fmt: skip
    """Submit or reattach, follow, collect, on a host that is up."""
    if c.conf.is_colab and c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
        matching.gate(c)  # before a session is paid for; other hosts at preflight
        colab.ensure_session(
            c.colab_session,
            gpu=c.conf.colab_gpu,
            tpu=c.conf.colab_tpu,
            high_mem=c.conf.colab_high_mem,
            fallback_gpus=c.conf.colab_fallback_gpus,
            timeout=c.conf.colab_timeout,
        )
    probe(c)
    c.sh(f"mkdir -p {c.remote}")
    try:
        queued = c.slurm_state()
        if queued is None:
            die(f"cannot read the Slurm queue on {c.host}; not submitting (a job may be running)")
        if queued:
            say(f"{c.name} is already queued or running on {c.host}: reattaching")
        else:
            rc, done = c.sh(f"cat {c.remote}/DONE 2>/dev/null", 30)
            finished = rc == 0 and bool(done.strip())
            other = trust.other_settings(c) if finished and not (rerun or do_resume) else None
            if other and c.mode != "full":  # its use is to prove these settings
                rerun = True
                say(
                    f"{c.name} finished under other settings (trust key {other}, now "
                    f"{c.trust_key}): it runs again, to prove these"
                )
            if finished and not (rerun or do_resume):
                say(
                    f"{c.name} already finished (exit {done.strip()}); pulling outputs only "
                    "(--resume continues a checkpointed job, --rerun runs it again)"
                    + (f". It ran under other settings (trust key {other})" if other else "")
                )
                first = done.split()[0]
                return pull_all(c, int(first) if first.isdigit() else 1)
            if (
                c.conf.is_ssh or c.conf.is_local
            ):  # one job at a time, checked before anything is sent
                detached.refuse_if_busy(c)
            if not do_resume:
                forget_pulls(c)  # a fresh run's pages are not the last run's: pull them all
            preflight(c)  # every submit: checkpoint declared, plan stated, assets verified
            trust.gate(c, skip_ladder)  # a full run needs a proven spec (smoke, then burn-in)
            system_host.ensure(c)  # `host.system`, on a host that has no image for it
            if finished and do_resume:
                resume(c)
            elif finished:
                set_aside(c)
            stage_wheels(c)  # private packages as locked wheels, built here: hosts lack the key
            for up in c.job["uploads"]:
                upload(c.sess, c.repo.root, c.remote, up)
            check_requires(c)
            submit(c, nice if nice is not None else int(c.job.get("host", {}).get("nice", 0)))
            trust.submitted(c, skip_ladder)
            signal_yield(c)
        if no_follow:
            say(f"{c.name} queued; not following (`pull` fetches its finished pages)")
            return 0
        code = follow(c, watchdog)
    except KeyboardInterrupt:
        say(f"detached; {c.name} keeps running on {c.host}. Rerun the same command to reattach")
        return 130
    if code == SESSION_LOST:
        return code  # nothing to pull from a host that is gone
    rc = pull_all(c, code)
    if (
        c.conf.is_colab
        and c.colab_session
        and c.conf.colab_auto_stop
        and isinstance(c.sess.remote, colab.ColabRemote)
    ):
        if keep_session or c.mode != "full" or rc != 0:
            why = (
                "--keep-session"
                if keep_session
                else f"mode={c.mode}"
                if c.mode != "full"
                else f"exit={rc}"
            )
            say(
                f"keeping Colab session {c.colab_session} alive ({why}; "
                f"stop with `colab stop -s {c.colab_session}` when done)"
            )
        else:
            colab.stop_session(c.colab_session)
    return rc


def fetch(c: Ctx) -> int:
    """`pull`; a pod whose finished job's results are home or on Drive is given back."""
    code = pull(c)
    if c.conf.is_runpod and not pods.settle(c, code):
        return 1
    return code


def stop(c: Ctx, release: bool = False) -> int:
    """End the job the way its host does it (control.py); a server that ended cleanly is pulled.
    RELEASE also gives back a Colab session or a pod, which `stop` alone keeps."""
    if not release:
        return pull(c) if c.control.stop(c) else 0
    code = 0
    if c.slurm_state() is None:
        say(f"{c.host} does not answer: giving it back without a word from {c.name}")
    elif c.control.stop(c):
        code = pull(c)
    else:
        for _ in range(FILING_S // 5):  # a stopped Drive job files its finished parts first
            if not c.slurm_state():
                break
            time.sleep(5)
    return code if c.control.release(c) else 1


def clean(c: Ctx, force: bool = False) -> int:
    """Delete a finished job's run folder. A folder counts as pulled when the state says so, when
    the local copy's manifest equals the host's sha256 manifest, or when the host's own PULLED
    marker matches the folder's manifest (the record is a hint, the host is the check). Many old
    runs at once: `retention.clean_old`."""
    if (
        c.conf.is_colab
        and c.colab_session
        and isinstance(c.sess.remote, colab.ColabRemote)
        and not colab.session_exists(c.colab_session)
    ):
        say(f"Colab session {c.colab_session} is already stopped")
        return 0
    state = c.slurm_state()
    if state is None:
        die(f"cannot read the Slurm queue on {c.host}; nothing deleted")
    if state:
        die(f"{c.name} is queued or running; `stop` it first")
    listing = ""
    if c.job.get("outputs_dir") and not (
        c.job.get("drive") and drive_spec.on_drive(c.sess, c.remote)
    ):
        _, listing = c.sh(
            f"cd {shlex.quote(c.job['outputs_dir'])} 2>/dev/null && "
            "for d in */; do echo ${d%/}; done"
        )
    unpulled = []
    for name in listing.split():
        if name in c.sess.get("synced", []):
            continue
        manifest = host_manifest(c.sess, f"{c.job['outputs_dir']}/{name}")
        if manifest is not None and (
            held_locally(c.local_root / name, manifest)
            or pulled_on_host(c.sess, f"{c.job['outputs_dir']}/{name}")
        ):
            c.sess["synced"] = sorted({*c.sess.get("synced", []), name})
        else:
            unpulled.append(name)
    if unpulled and not force:
        die(
            f"outputs {unpulled} were never pulled (no verified local copy matches the host); "
            "`run` or `pull` fetches them, or pass --force"
        )
    if not c.conf.is_colab:
        holds.refuse_if_held(c.sess, c.conf, c.remote)
    c.sh(f"rm -rf {shlex.quote(c.remote)}", timeout=600)
    if c.conf.is_colab and c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
        colab.stop_session(c.colab_session)
    say(f"removed {c.remote} (shared caches kept)")
    return 0
