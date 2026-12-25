"""Host status: GPU, memory, disk floor/budget, untagged folders, Slurm queue (live run drivers on
a detached host), and runs."""

from __future__ import annotations

from . import colab, pods, portable, trust
from .detached import live_runs_script
from .health import ghost_message, ghost_scan
from .repo import Repo
from .ssh import Remote, Session
from .watch import status_snippet


def status(repo: Repo, host: str | None = None, remote: Remote | None = None) -> str:
    conf = repo.host(host)
    if conf.is_colab and remote is None:
        return colab.usage_status(conf.name)
    if conf.is_runpod and not pods.booked(repo, conf.name):
        return pods.describe(repo, conf)
    sess = Session(repo.state, f"host-{conf.name}-status", remote or conf.remote())
    root = conf.root
    if conf.is_detached:  # no Slurm: the live run drivers are the queue
        queue = live_runs_script(root, "${d##*/} running, pid $p", conf.is_local)
        running = 'elif test -f $d/PID; then s="pid $(cat $d/PID)"; '
    else:
        queue = f"squeue -o '%.8i %.24j %.10T %.10M %R'; {ghost_scan()}"
        running = 'elif test -f $d/SLURM_JOB; then s="slurm $(cat $d/SLURM_JOB)"; '
    rc, out = sess.run(
        f"export PATH={':'.join(conf.path)}:$PATH; nvidia-smi --query-gpu=name,utilization.gpu,"
        f"memory.used,memory.total --format=csv,noheader; free -g | sed -n 2p; "
        f"mkdir -p {root}/runs && {portable.free_gib(root)}; {portable.used_gib(root)}; "
        f'for d in {root}/*/; do [ -d "$d" ] || continue; n=$(basename "$d"); '
        'case "$n" in runs|shared|assets|stage-d1-code|stage-d1-state) continue;; esac; '
        '[ -f "$d/asset.json" ] || echo "untagged $n"; done; '
        f"echo '-- queue'; "
        f"{queue}; echo '-- runs'; "
        f'for d in {root}/runs/*/; do [ -d "$d" ] || continue; n=$(basename $d); '
        f'if test -f $d/DONE; then c=$(cat $d/DONE); s="exit $c"; '
        f'[ "$c" = 0 ] || s="FAILED exit $c"; '
        f"{running}"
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
        running = rest.startswith(("slurm ", "pid "))
        if runs and running and name in levels:  # running: its spec's trust
            line = f"{line}; trust {levels[name]}"
        lines.append(line)
    return "\n".join([*warnings, *lines])
