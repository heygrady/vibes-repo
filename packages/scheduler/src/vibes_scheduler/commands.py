"""The commands: run (submit or reattach, follow, pull), pull, status, stop, clean.

Each takes a `Ctx` and returns an exit code (or None); the CLI exits with it. Leaving `run`
(Ctrl-C, sleep, lost network) never stops the job on the host: rerun the same command to reattach.
"""

from __future__ import annotations

import json
import shlex
import time
from pathlib import Path

from . import colab, serve, spec, trust
from .health import ghost_message, ghost_scan, health_tick
from .host import Ctx, check_requires, preflight, probe, submit
from .log import die, say
from .pull import (
    held_locally,
    host_manifest,
    mark_run_pulled,
    pull_dir,
    pull_pages,
    pull_top_files,
    pulled_on_host,
    sync_outputs,
    unpulled_pages,
)
from .repo import Repo
from .ssh import Remote, Session
from .transfer import upload
from .watch import DRIVER_FOLDERS, PLAN, PLAN_FILE, judge, plan_skipped, status_snippet
from .workspace import problems as uploads_problems

POLL_S = 30
SYNC_S = 300
PULL_ATTEMPTS = 30
RETRY_S = 60


def failed_line(name: str, code: int) -> str:
    return f"FAILED: {name} exited with code {code} (its outputs may be partial; see run.log)"


def host_exit(c: Ctx) -> int | None:
    """The exit code the host wrote to DONE (None: not finished)."""
    rc, done = c.sh(f"cat {c.remote}/DONE 2>/dev/null", 30)
    first = done.split()[0] if rc == 0 and done.split() else ""
    return None if not first else int(first) if first.isdigit() else 1


def pull_finished(c: Ctx) -> None:
    """Pull finished pages (`page_marker` jobs) until none are left; the record comes first."""
    c.record()
    while pull_pages(c.sess, c.job, c.local_root):
        pass


def judge_run(c: Ctx) -> str | None:
    """Judge the run's telemetry with job-doctor on the host, before the pull carries the report
    home (watch.judge; a burn-in keeps its envelope); prints the verdict and returns it (None:
    unjudged), never changing the exit code."""
    return judge(c.sh, c.job, c.remote, c.conf.host_core, envelope=c.mode == "burnin")


def results_pulled(c: Ctx) -> bool:
    """A pulled folder of the job's own (not the driver's telemetry or plan), or a plan that said
    there was nothing to run."""
    names = [*c.sess.get("synced", []), *c.sess.get("pulled_pages", [])]
    return any(n not in DRIVER_FOLDERS for n in names) or plan_skipped(
        c.local_root / PLAN / PLAN_FILE
    )


def pull_all(c: Ctx, code: int) -> int:
    verdict = judge_run(c)
    for attempt in range(1, PULL_ATTEMPTS + 1):
        try:
            pull_finished(c)
            failed = sync_outputs(c.sess, c.job, c.local_root, final=True)
            pull_top_files(c.sess, c.job, c.local_root)  # DONE, job.json: no folder holds them
            if failed:
                code = code or 1
                say(f"{failed} output(s) could not be verified; rerun pull to retry")
            break
        except Exception as e:
            say(f"output sync failed (attempt {attempt}): {type(e).__name__}: {e}; retrying")
        time.sleep(RETRY_S)
    else:
        say(
            f"outputs could not be pulled in {PULL_ATTEMPTS} attempts; they stay on the host; rerun"
        )
        return code or 1
    missing = unpulled_pages(c.sess, c.job, c.local_root)
    if missing:
        say(f"{len(missing)} finished page folder(s) on the host were never pulled into "
            f"{c.local_root}: {', '.join(missing[:5])}; rerun `pull` to retry")  # fmt: skip
        code = code or 1
    burnin = c.mode == "burnin"  # a time-boxed burn-in's result is its telemetry
    if code == 0 and c.job.get("outputs_dir") and not burnin and not results_pulled(c):
        say(f"the job succeeded but no {c.job['outputs_dir']}/*/ folder held a done marker")
        code = 1
    if not code:
        mark_run_pulled(c.sess, c.remote)  # the run-level proof `clean --older-than` reads
    c.sh(f"mkdir -p {c.remote}/logs && cp {c.remote}/run.log {c.remote}/slurm.out {c.remote}/logs/")
    (c.local_root / "_logs" / ".verified").unlink(missing_ok=True)  # logs grow: always re-pull
    pull_dir(c.sess, c.remote + "/logs", c.local_root / "_logs")
    trust.finished(c, code, verdict)
    return code


GONE_POLLS = 3  # unlisted polls with no accounting answer before a job counts as gone


def gone_verdict(ended: bool | None, unlisted: int) -> str:
    """Whether a job squeue no longer lists has ended: "gone" when Slurm accounting says it
    ended, "running" when accounting says it is still active, "wait" while accounting cannot say
    and fewer than GONE_POLLS earlier polls also missed it (a squeue blip is not an ending)."""
    if ended is True:
        return "gone"
    if ended is False:
        return "running"
    return "gone" if unlisted + 1 >= GONE_POLLS else "wait"


def follow(c: Ctx) -> int:
    """Tail run.log and pull finished folders until DONE. Network loss is waited out."""
    last_lines, last_sync, last_state, unlisted = 0, 0.0, "", 0
    next_health: float | None = None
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
            say(f"job finished with exit code {code}" if code == 0 else failed_line(c.name, code))
            return code
        state = c.slurm_state()
        if state is None:
            say("queue read failed; retrying. The job keeps running on the host")
            time.sleep(POLL_S)
            continue
        if not state and c.sh(f"test -f {c.remote}/DONE", 30)[0] == 0:
            continue  # it finished between the two reads: the next pass reads DONE
        if not state:
            verdict = gone_verdict(c.slurm_ended(), unlisted)
            unlisted += 1
            if verdict == "running":
                say("squeue does not list the job but Slurm accounting says it is active; waiting")
            if verdict != "gone":
                time.sleep(POLL_S)
                continue
            # gone from the queue without DONE: Slurm killed it (time, memory) or it was cancelled
            _, tail = c.sh(f"tail -n 5 {c.remote}/slurm.out 2>/dev/null", 30)
            say(f"the Slurm job left the queue without DONE: {tail.strip() or 'no slurm.out'}")
            return 1
        unlisted = 0
        if state != last_state:
            say(f"slurm: {state}")
            last_state = state
        if state.startswith("RUNNING"):
            next_health = health_tick(c, next_health, time.time())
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
    if c.conf.is_colab:
        return
    sig = c.repo.yield_signal
    if sig and not c.name.startswith(sig.prefix):
        c.sh(
            f"squeue -h -t R -o %j | grep -q '^{sig.prefix}' && "
            f"touch {c.root}/{sig.shared}/{sig.signal} || true",
            30,
        )


def run(
    c: Ctx, rerun: bool = False, do_resume: bool = False, nice: int | None = None,
    no_follow: bool = False, skip_ladder: str | None = None, keep_session: bool = False,
) -> int:  # fmt: skip
    if c.conf.is_colab and c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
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
            if finished and not (rerun or do_resume):
                say(
                    f"{c.name} already finished (exit {done.strip()}); pulling outputs only "
                    "(--resume continues a checkpointed job, --rerun runs it again)"
                )
                first = done.split()[0]
                return pull_all(c, int(first) if first.isdigit() else 1)
            if not do_resume:
                forget_pulls(c)  # a fresh run's pages are not the last run's: pull them all
            preflight(c)  # every submit: checkpoint declared, plan stated, assets verified
            trust.gate(c, skip_ladder)  # a full run needs a proven spec (smoke, then burn-in)
            if finished and do_resume:
                resume(c)
            elif finished:
                set_aside(c)
            for up in c.job["uploads"]:
                upload(c.sess, c.repo.root, c.remote, up)
            check_requires(c)
            submit(c, nice if nice is not None else int(c.job.get("host", {}).get("nice", 0)))
            trust.submitted(c, skip_ladder)
            signal_yield(c)
        if no_follow:
            say(f"{c.name} queued; not following (`pull` fetches its finished pages)")
            return 0
        code = follow(c)
    except KeyboardInterrupt:
        say(f"detached; {c.name} keeps running on {c.host}. Rerun the same command to reattach")
        return 130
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


def doctor(repo: Repo, job_files: list[Path]) -> int:
    """Check each job's uploads (read raw) and its GPU rule (spec: no `expandable_segments`): a
    hand list that misses closure members of the packages its scripts sync is a failure (exit 1);
    an extra absent from the checkout is a warning."""
    bad = 0
    for path in job_files:
        job = json.loads(path.read_text())
        found, warned = uploads_problems(repo.root, job, repo.workspace_data_file)
        texts = {
            str(job[key]): (repo.root / job[key]).read_text()
            for key in ("setup_script", "run_script")
            if job.get(key) and (repo.root / job[key]).is_file()
        }
        found = [*found, *spec.script_problems(job, texts)]
        found += [
            p
            for p in (
                spec.telemetry_problem(job),
                spec.plan_command_problem(job),
                spec.ladder_problem(job),
                serve.problem(job),
            )
            if p
        ]
        found += spec.modes_problems(job)
        warned = [*warned, *filter(None, [spec.code_version_warning(job)])]
        for line in found:
            say(f"FAIL {path.name}: {line}")
        for line in warned:
            say(f"warning {path.name}: {line}")
        if not found and not warned:
            say(f"ok {path.name}")
        bad += bool(found)
    return 1 if bad else 0


def pull(c: Ctx) -> int:
    """Pull a job's finished pages (`page_marker`), its folders and its declared `outputs`, no
    submit. Once the host's DONE exists every folder and declared output is pulled, each
    sha-verified; a failed job and a declared output that is missing are said out loud."""
    before = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    code = host_exit(c)
    verdict = judge_run(c)
    pull_finished(c)
    failed = sync_outputs(c.sess, c.job, c.local_root, final=code is not None)
    pull_top_files(c.sess, c.job, c.local_root)
    missing = unpulled_pages(c.sess, c.job, c.local_root)
    if missing:
        say(f"{len(missing)} finished page folder(s) on the host were never pulled: "
            f"{', '.join(missing[:5])}")  # fmt: skip
        failed += len(missing)
    after = len(c.sess.get("pulled_pages", [])) + len(c.sess.get("synced", []))
    say(f"{after - before} new pages or folders pulled to {c.local_root}")
    if code is not None and not failed:
        trust.finished(c, code, verdict)
    if code:
        say(failed_line(c.name, code))
    if failed:
        say(f"{failed} output(s) could not be pulled; rerun `pull` to retry")
    return 1 if (code or failed) else 0


def status(repo: Repo, host: str | None = None, remote: Remote | None = None) -> str:
    conf = repo.host(host)
    if conf.is_colab and remote is None:
        return colab.usage_status(conf.name)
    sess = Session(repo.state, f"host-{conf.name}-status", remote or Remote(conf.ssh))
    root = conf.root
    rc, out = sess.run(
        f"export PATH={':'.join(conf.path)}:$PATH; nvidia-smi --query-gpu=name,utilization.gpu,"
        f"memory.used,memory.total --format=csv,noheader; free -g | sed -n 2p; "
        f"mkdir -p {root}/runs && df -BG --output=avail {root} | tail -1; "
        f"du -sBG {root} 2>/dev/null | awk '{{print \"disk_used \" $1}}'; "
        f'for d in {root}/*/; do [ -d "$d" ] || continue; n=$(basename "$d"); '
        'case "$n" in runs|shared|assets|stage-d1-code|stage-d1-state) continue;; esac; '
        '[ -f "$d/asset.json" ] || echo "untagged $n"; done; '
        f"echo '-- queue'; "
        f"squeue -o '%.8i %.24j %.10T %.10M %R'; {ghost_scan()}; echo '-- runs'; "
        f'for d in {root}/runs/*/; do [ -d "$d" ] || continue; n=$(basename $d); '
        f'if test -f $d/DONE; then c=$(cat $d/DONE); s="exit $c"; '
        f'[ "$c" = 0 ] || s="FAILED exit $c"; '
        f'elif test -f $d/SLURM_JOB; then s="slurm $(cat $d/SLURM_JOB)"; '
        f"{status_snippet(conf.host_core)}else s=idle; fi; "
        f'echo "$n: $s"; done',
        60,  # job-doctor reads each running job's telemetry
    )
    if rc != 0:
        return f"host {conf.name} does not answer (ssh {rc})"
    levels, runs = trust.run_levels(repo.state), False
    lines = []
    warnings = []
    for line in out.splitlines():
        w = line.split()
        if len(w) == 1 and w[0].endswith("G") and w[0][:-1].isdigit():
            avail_gib = float(w[0][:-1])
            if conf.min_free_gib is not None and avail_gib < conf.min_free_gib:
                warnings.append(
                    f"WARNING: host {conf.name} free disk ({avail_gib:.0f}G) is below floor "
                    f"({conf.min_free_gib:.0f}G)"
                )
        if len(w) == 2 and w[0] == "disk_used" and w[1].endswith("G") and w[1][:-1].isdigit():
            used_gib = float(w[1][:-1])
            budget = conf.soft_budget_gib
            suffix = f" (budget {budget:.0f}G)" if budget is not None else ""
            lines.append(f"disk used under {root}: {used_gib:.0f}G{suffix}")
            if budget is not None and used_gib > budget:
                warnings.append(
                    f"WARNING: {root} uses {used_gib:.0f}G, over soft_budget_gib={budget:.0f}G"
                )
            continue
        if len(w) == 2 and w[0] == "untagged":
            warnings.append(
                f"WARNING: untagged top-level folder under {root}: {w[1]} (no asset.json)"
            )
            continue
        if len(w) >= 3 and w[0] == "ghost":
            line = ghost_message(w[1], w[2])
        runs = runs or line == "-- runs"
        name, _, rest = line.partition(": ")
        if runs and rest.startswith("slurm ") and name in levels:  # running: its spec's trust
            line = f"{line}; trust {levels[name]}"
        lines.append(line)
    return "\n".join([*warnings, *lines])


def stop(c: Ctx) -> int:
    if c.conf.is_colab:
        state = c.slurm_state()
        if state:
            c.sh(f'p=$(cat {c.remote}/PID 2>/dev/null) && kill "$p" 2>/dev/null || true', 30)
        if c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
            colab.stop_session(c.colab_session)
        say(f"stopped {c.name} on {c.host}")
        return 0
    state = c.slurm_state()
    if state is None:
        die(f"cannot read the Slurm queue on {c.host}; nothing cancelled")
    if not state:
        say(f"{c.name} is not queued or running on {c.host}")
        return 0
    if serve.is_server(c.job) and "RUNNING" in state and serve.stop_cleanly(c):
        return pull(c)
    c.sh(f"scancel $(cat {c.remote}/SLURM_JOB)")
    say(f"cancelled {c.name} on {c.host}")
    return 0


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
    if c.job.get("outputs_dir"):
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
    c.sh(f"rm -rf {shlex.quote(c.remote)}", timeout=600)
    if c.conf.is_colab and c.colab_session and isinstance(c.sess.remote, colab.ColabRemote):
        colab.stop_session(c.colab_session)
    say(f"removed {c.remote} (shared caches kept)")
    return 0
