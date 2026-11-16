"""The commands: run (submit or reattach, follow, pull), pull, status, stop, clean.

Each takes a `Ctx` and returns an exit code (or None); the CLI exits with it. Leaving `run`
(Ctrl-C, sleep, lost network) never stops the job on the host: rerun the same command to reattach.
"""

from __future__ import annotations

import shlex
import time

from . import spec
from .host import Ctx, preflight, probe, submit
from .log import die, say
from .pull import pull_dir, pull_pages, pull_top_files, sync_outputs
from .repo import Repo
from .ssh import Remote, Session
from .transfer import upload

POLL_S = 30
SYNC_S = 300
PULL_ATTEMPTS = 30
RETRY_S = 60


def pull_finished(c: Ctx) -> None:
    """Pull finished pages (`page_marker` jobs) until none are left; the record comes first."""
    c.record()
    while pull_pages(c.sess, c.job, c.local_root):
        pass


def pull_all(c: Ctx, code: int) -> int:
    for attempt in range(1, PULL_ATTEMPTS + 1):
        try:
            pull_finished(c)
            sync_outputs(c.sess, c.job, c.local_root, final=bool(c.job.get("page_marker")))
            pull_top_files(c.sess, c.job, c.local_root)  # DONE, job.json: no folder holds them
            break
        except Exception as e:
            say(f"output sync failed (attempt {attempt}): {type(e).__name__}: {e}; retrying")
        time.sleep(RETRY_S)
    else:
        say(
            f"outputs could not be pulled in {PULL_ATTEMPTS} attempts; they stay on the host; rerun"
        )
        return code or 1
    if code == 0 and not (c.sess.get("synced") or c.sess.get("pulled_pages")):
        say(f"the job succeeded but no {c.job['outputs_dir']}/*/ folder held a done marker")
        code = 1
    c.sh(f"mkdir -p {c.remote}/logs && cp {c.remote}/run.log {c.remote}/slurm.out {c.remote}/logs/")
    (c.local_root / "_logs" / ".verified").unlink(missing_ok=True)  # logs grow: always re-pull
    pull_dir(c.sess, c.remote + "/logs", c.local_root / "_logs")
    return code


def follow(c: Ctx) -> int:
    """Tail run.log and pull finished folders until DONE. Network loss is waited out."""
    last_lines, last_sync, last_state = 0, 0.0, ""
    while True:
        rc, out = c.sh(f"cat {c.remote}/DONE 2>/dev/null; echo @@; wc -l < {c.remote}/run.log", 30)
        if rc != 0 or "@@" not in out:
            say(f"host read failed (ssh {rc}); retrying. The job keeps running on the host")
            time.sleep(POLL_S)
            continue
        done, _, lines = out.partition("@@")
        lines = lines.strip()
        if lines.isdigit() and int(lines) > last_lines:
            _, tail = c.sh(f"tail -n {min(15, int(lines) - last_lines)} {c.remote}/run.log", 30)
            for line in tail.splitlines():
                print("  | " + line[:220], flush=True)
            last_lines = int(lines)
        if done.strip():
            first = done.strip().split()[0]
            code = int(first) if first.isdigit() else 1
            say(f"job finished with exit code {code}")
            return code
        state = c.slurm_state()
        if not state and c.sh(f"test -f {c.remote}/DONE", 30)[0] == 0:
            continue  # it finished between the two reads: the next pass reads DONE
        if not state:
            # gone from the queue without DONE: Slurm killed it (time, memory) or it was cancelled
            _, tail = c.sh(f"tail -n 5 {c.remote}/slurm.out 2>/dev/null", 30)
            say(f"the Slurm job left the queue without DONE: {tail.strip() or 'no slurm.out'}")
            return 1
        if state != last_state:
            say(f"slurm: {state}")
            last_state = state
        if time.time() - last_sync > c.job.get("page_pull_seconds", SYNC_S):
            try:
                pull_finished(c)
                sync_outputs(c.sess, c.job, c.local_root)
            except Exception as e:
                say(f"periodic output sync failed: {type(e).__name__}: {e}")
            last_sync = time.time()
        time.sleep(POLL_S)


def set_aside(c: Ctx) -> None:
    """--rerun: earlier outputs move aside on both ends, so the new run writes and pulls fresh."""
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out = shlex.quote(c.job["outputs_dir"])
    c.sh(f"test -d {out} && mv {out} {out}.before-{stamp}; rm -f {c.remote}/DONE; true", 60)
    for name in c.sess.get("synced", []):
        if (c.local_root / name).exists():
            (c.local_root / name).rename(c.local_root / f"{name}.before-{stamp}")
    c.sess["synced"] = []
    c.sess["pulled_pages"] = []
    say(f"earlier outputs set aside as *.before-{stamp}; setup stays done")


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
    if sig and not c.name.startswith(sig.prefix):
        c.sh(
            f"squeue -h -t R -o %j | grep -q '^{sig.prefix}' && "
            f"touch {c.root}/{sig.shared}/{sig.signal} || true",
            30,
        )


def run(
    c: Ctx, rerun: bool = False, do_resume: bool = False, nice: int | None = None,
    no_follow: bool = False,
) -> int:  # fmt: skip
    probe(c)
    c.sh(f"mkdir -p {c.remote}")
    try:
        if c.slurm_state():
            say(f"{c.name} is already queued or running on {c.host}: reattaching")
        else:
            rc, done = c.sh(f"cat {c.remote}/DONE 2>/dev/null", 30)
            finished = rc == 0 and bool(done.strip())
            if finished and not (rerun or do_resume):
                say(
                    f"{c.name} already finished (exit {done.strip()}); pulling outputs only "
                    "(--resume continues a checkpointed job, --rerun runs it again)"
                )
                first = done.split()[0]
                return pull_all(c, int(first) if first.isdigit() else 1)
            preflight(c)  # every submit: checkpoint declared, plan stated, assets verified
            if finished and do_resume:
                resume(c)
            elif finished:
                set_aside(c)
            for up in c.job["uploads"]:
                upload(c.sess, c.repo.root, c.remote, up)
            submit(c, nice if nice is not None else int(c.job.get("host", {}).get("nice", 0)))
            signal_yield(c)
        if no_follow:
            say(f"{c.name} queued; not following (`pull` fetches its finished pages)")
            return 0
        code = follow(c)
    except KeyboardInterrupt:
        say(f"detached; {c.name} keeps running on {c.host}. Rerun the same command to reattach")
        return 130
    return pull_all(c, code)


def pull(c: Ctx) -> int:
    """Pull a job's finished pages (`page_marker`) and folders (`done_marker`), no submit."""
    before = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    pull_finished(c)
    sync_outputs(c.sess, c.job, c.local_root)
    pull_top_files(c.sess, c.job, c.local_root)
    after = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    say(f"{after - before} new pages or folders pulled to {c.local_root}")
    return 0


def status(repo: Repo, host: str | None = None, remote: Remote | None = None) -> str:
    conf = repo.host(host)
    sess = Session(repo.state, f"host-{conf.name}-status", remote or Remote(conf.ssh))
    root = conf.root
    rc, out = sess.run(
        f"export PATH={':'.join(conf.path)}:$PATH; nvidia-smi --query-gpu=name,utilization.gpu,"
        f"memory.used,memory.total --format=csv,noheader; free -g | sed -n 2p; "
        f"mkdir -p {root}/runs && df -h --output=avail {root} | tail -1; echo '-- queue'; "
        f"squeue -o '%.8i %.24j %.10T %.10M %R'; echo '-- runs'; "
        f'for d in {root}/runs/*/; do [ -d "$d" ] || continue; n=$(basename $d); '
        f'if test -f $d/DONE; then s="exit $(cat $d/DONE)"; '
        f'elif test -f $d/SLURM_JOB; then s="slurm $(cat $d/SLURM_JOB)"; else s=idle; fi; '
        f'echo "$n: $s"; done',
        30,
    )
    return out if rc == 0 else f"host {conf.name} does not answer (ssh {rc})"


def stop(c: Ctx) -> int:
    if not c.slurm_state():
        say(f"{c.name} is not queued or running on {c.host}")
        return 0
    c.sh(f"scancel $(cat {c.remote}/SLURM_JOB)")
    say(f"cancelled {c.name} on {c.host}")
    return 0


def clean(c: Ctx, force: bool = False) -> int:
    if c.slurm_state():
        die(f"{c.name} is queued or running; `stop` it first")
    _, listing = c.sh(
        f"cd {shlex.quote(c.job['outputs_dir'])} 2>/dev/null && for d in */; do echo ${{d%/}}; done"
    )
    unpulled = [n for n in listing.split() if n not in c.sess.get("synced", [])]
    if unpulled and not force:
        die(f"outputs {unpulled} were never pulled; `run` pulls them, or pass --force")
    c.sh(f"rm -rf {shlex.quote(c.remote)}", timeout=600)
    say(f"removed {c.remote} (shared caches kept)")
    return 0
