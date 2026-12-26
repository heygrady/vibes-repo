"""`vibes-scheduler`: run a job on a host, pull its outputs, manage asset replicas.

    vibes-scheduler [--repo DIR] run JOB.json [--mode smoke|burnin|full] [--set K=V ...]
        [--host H] [--rerun | --resume] [--nice N] [--no-follow] [--skip-ladder REASON]
        [--book PRICE]
    vibes-scheduler [--repo DIR] where JOB.json [--mode M] [--set K=V ...] [--json]
    vibes-scheduler [--repo DIR] pull JOB.json [--mode M] [--set K=V ...] [--host H]
    vibes-scheduler [--repo DIR] stop JOB.json [--mode M] [--set K=V ...] [--host H] [--release]
    vibes-scheduler [--repo DIR] pod status|end --host H [--force]
    vibes-scheduler [--repo DIR] clean JOB.json [--mode M] [--set K=V ...] [--force]
    vibes-scheduler [--repo DIR] queue run|status JOB.json [--set K=V ...] [--host H]
    vibes-scheduler [--repo DIR] trust JOB.json [--set K=V ...]
    vibes-scheduler [--repo DIR] trust rejudge JOB.json --run NAME|SLURM [--set K=V ...]
        [--steps FILE] [--telemetry DIR] [--host-core EXE]
    vibes-scheduler [--repo DIR] clean --older-than 7d [--host H] [--dry-run] [--keep-unproven]
    vibes-scheduler [--repo DIR] clean --envs [--host H] [--dry-run]
    vibes-scheduler [--repo DIR] status [--host H]
    vibes-scheduler [--repo DIR] storage [--host H | --gdrive [SPEC]]
        [--fix] [--dry-run] [--force] [--json]
    vibes-scheduler [--repo DIR] places [--with REPO ...]
    vibes-scheduler [--repo DIR] host hold RUN... (--until DATE --why TEXT | --release) [--host H]
    vibes-scheduler [--repo DIR] host rm --host H PATH... [--replica-of LOCAL] [--why TEXT]
        [--dry-run]
    vibes-scheduler [--repo DIR] new parts|result NAME --recipe R --reads FOLDER --writes FOLDER
    vibes-scheduler [--repo DIR] doctor JOB.json [JOB.json ...]
    vibes-scheduler [--repo DIR] assets manifest NAME [--version V]
    vibes-scheduler [--repo DIR] assets push NAME --version V [--host H] [--from-version OLD]
    vibes-scheduler [--repo DIR] assets fetch|publish NAME --version V [--host H]
    vibes-scheduler [--repo DIR] assets status [--host H]

The repo is found by walking up from the current folder to a `scheduler.json` (docs/adopting.md).
Exit codes: 0 ok, 1 failure, 2 usage. Results on stdout and progress lines with a timestamp;
Ctrl-C detaches and never stops the job.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import (
    asset_drive,
    assets,
    commands,
    envs,
    holds,
    input_cache,
    new,
    places,
    pods,
    queue_live,
    rejudge,
    retention,
    safe_delete,
    spec,
    spec_doctor,
    status,
    storage,
    tiers,
    transports,
    trust,
    trust_place,
    where,
)
from .host import Ctx
from .repo import Repo
from .ssh import Session


def _ctx(repo: Repo, a: argparse.Namespace) -> Ctx:
    values = dict(kv.split("=", 1) for kv in getattr(a, "set", None) or [])
    return Ctx(repo, Path(a.job), a.host, values, mode=getattr(a, "mode", None) or "full")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="vibes-scheduler",
        description=__doc__,
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    p.add_argument("--repo", type=Path, help="the repo root (default: found upward from here)")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--host", help="a name from the hosts file (default: its `default`)")
    job = argparse.ArgumentParser(add_help=False, parents=[common])
    job.add_argument("job")
    job.add_argument("--set", action="append", help="KEY=VALUE substituted for ${KEY} in the job")
    mode_help = "the proving ladder's run: smoke, burnin or full (default; docs/spec.md)"
    job.add_argument("--mode", choices=spec.MODES, default="full", help=mode_help)
    sub = p.add_subparsers(dest="command", required=True)
    r = sub.add_parser("run", parents=[job], help="upload, submit or reattach, follow, pull")
    again = r.add_mutually_exclusive_group()
    again.add_argument("--rerun", action="store_true", help="run a finished job again, fresh")
    again.add_argument(
        "--resume", action="store_true", help="continue a checkpointed job over its finished parts"
    )
    r.add_argument("--nice", type=int, help="Slurm nice: higher waits behind other jobs")
    r.add_argument("--no-follow", action="store_true", help="submit and return; `pull` later")
    r.add_argument(
        "--skip-ladder", metavar="REASON", help="run an untrusted spec full anyway, saying why"
    )
    r.add_argument(
        "--keep-session",
        action="store_true",
        help="keep a Colab session or a pod after the run finishes (for chained runs)",
    )
    r.add_argument(
        "--book", type=float, metavar="PRICE",
        help="a runpod host: rent a pod for this run, at up to PRICE dollars an hour",
    )  # fmt: skip
    w = sub.add_parser("where", help="the hosts a job fits, from the files alone (no connection)")
    w.add_argument("job")
    w.add_argument("--set", action="append", help="KEY=VALUE substituted for ${KEY} in the job")
    w.add_argument("--mode", choices=spec.MODES, default="full", help=mode_help)
    w.add_argument("--json", action="store_true", help="gaps, unknowns and host facts as JSON")
    qp = sub.add_parser(
        "queue", parents=[common], help="a queue job to its end: ladder once, chunks, mirror"
    )
    qp.add_argument("queue_command", choices=("run", "status"))
    qp.add_argument("job")
    qp.add_argument("--set", action="append", help="KEY=VALUE substituted for ${KEY} in the job")
    t = sub.add_parser("trust", help="a job spec's trust key, level and recorded runs")
    t.add_argument("words", nargs="+", metavar="[rejudge] JOB", help="JOB, or rejudge JOB")
    t.add_argument("--set", action="append", help="KEY=VALUE substituted for ${KEY} in the job")
    t.add_argument("--run", help="rejudge: the recorded run (its name or Slurm job)")
    t.add_argument("--steps", type=Path, help="rejudge: step marks for a run that wrote none")
    t.add_argument("--telemetry", type=Path, help="rejudge: the telemetry folder (default: pulled)")
    t.add_argument("--host-core", default="host-core", help="rejudge: the local host-core")
    sub.add_parser("pull", parents=[job], help="pull a job's finished pages")
    sub.add_parser("status", parents=[common], help="GPU, memory, disk, queue and runs")
    n = sub.add_parser("new", help="write a portable job: one spec, one short script")
    n.add_argument("shape", choices=new.SHAPES, help="many parts, or one whole result")
    n.add_argument("name")
    n.add_argument("--recipe", help="the environment recipe; omit it to list the repo's")
    n.add_argument("--reads", required=True, metavar="FOLDER", help="the input folder on Drive")
    n.add_argument("--writes", required=True, metavar="FOLDER", help="the product's Drive folder")
    n.add_argument("--tier", choices=tiers.LADDER, default="cpu", help="the smallest card it needs")
    n.add_argument("--dir", type=Path, help="where to write (default: jobs/ beside the hosts file)")
    d = sub.add_parser("doctor", help="what is wrong with a job file, read without a host")
    d.add_argument("jobs", nargs="+", help="job files or folders (read raw: ${VAR} paths are skipped)")
    so = sub.add_parser("stop", parents=[job], help="end the job; a rented machine is kept")
    so.add_argument("--release", action="store_true", help="also end its Colab session or its pod")
    pd = sub.add_parser("pod", parents=[common], help="the pod rented for a runpod host")
    pd.add_argument("pod_command", choices=("status", "end"))
    pd.add_argument("--force", action="store_true", help="end it although a job runs on it")
    cl = sub.add_parser("clean", parents=[common], help="delete a finished run, or old runs")
    cl.add_argument("job", nargs="?", help="a job file (one run), or none with --older-than")
    cl.add_argument("--set", action="append", help="KEY=VALUE substituted for ${KEY} in the job")
    cl.add_argument("--mode", choices=spec.MODES, default="full", help=mode_help)
    cl.add_argument("--older-than", help="every run past this age (7d), pulled or not")
    cl.add_argument(
        "--keep-unproven",
        action="store_true",
        help="with --older-than: keep finished runs without pull proof, and unfinished ones",
    )
    cl.add_argument("--uv-cache", action="store_true", help="clean uv cache when the host is idle")
    cl.add_argument(
        "--envs",
        action="store_true",
        help="evict environments by the keep rule (host store and its Drive tier)",
    )
    cl.add_argument(
        "--dry-run", action="store_true", help="with --older-than/--uv-cache/--envs: list only"
    )
    cl.add_argument("--force", action="store_true", help="delete although outputs were not pulled")
    asub = sub.add_parser("assets", help="replicas on the host by name and version").add_subparsers(
        dest="assets_command", required=True
    )
    m = asub.add_parser("manifest", help="build the manifest of an asset's archive copy")
    m.add_argument("name")
    m.add_argument("--version", help="the version name (default: the manifest digest)")
    pu = asub.add_parser("push", parents=[common], help="rsync a replica, then verify by Slurm")
    pu.add_argument("name")
    pu.add_argument("--version", required=True)
    pu.add_argument("--from-version", help="an asset with a `sqlite` file: seed from this version")
    for step, what in (
        ("fetch", "the host takes a version from Drive and verifies it"),
        ("publish", "a host's verified replica goes to its home on Drive"),
    ):
        mv = asub.add_parser(step, parents=[common], help=what)
        mv.add_argument("name")
        mv.add_argument("--version", required=True)
    asub.add_parser("status", parents=[common], help="replicas on the host and whether verified")
    pr = asub.add_parser(
        "prune", parents=[common], help="keep newest N verified versions per asset"
    )
    pr.add_argument("--keep", type=int, default=2, help="verified versions to keep per asset (2)")
    pr.add_argument("--dry-run", action="store_true", help="list old replicas without deleting")
    st = sub.add_parser("storage", parents=[common], help="the storage doctor on a host or Drive")
    st.add_argument(
        "--gdrive", nargs="?", const="", metavar="SPEC",
        help="the repo's Drive folder: <remote>:projects/<repo> (or Colab's mount), or SPEC",
    )  # fmt: skip
    st.add_argument("--fix", action="store_true", help="prune caches over budget, expired scratch")
    st.add_argument("--dry-run", action="store_true", help="with --fix: list what would go")
    st.add_argument("--json", action="store_true", help="rows and findings as JSON")
    st.add_argument("--force", action="store_true", help="with --gdrive --fix: pass the cap")
    pl = sub.add_parser("places", help="one table: the Mac, the hosts and Drive, used and budget")
    pl.add_argument(
        "--with", dest="others", action="append", type=Path, metavar="REPO",
        help="another repo's places in the same table",
    )  # fmt: skip
    hrm = sub.add_parser("host", help="host folders").add_subparsers(
        dest="host_command", required=True
    )
    rm = hrm.add_parser("rm", parents=[common], help="safe delete: link guard, replica proof, log")
    rm.add_argument("paths", nargs="+", metavar="PATH", help="absolute, or under the host root")
    rm.add_argument(
        "--replica-of", type=Path, help="local copy: refuse when a file is only on the host"
    )
    rm.add_argument("--why", help="the reason, for the cleanup log")
    rm.add_argument("--dry-run", action="store_true", help="say what would go; delete nothing")
    rm.add_argument("--force", action="store_true", help="also remove a held run")
    hh = hrm.add_parser("hold", parents=[common], help="keep run folders from every deletion")
    hh.add_argument(
        "runs",
        nargs="+",
        metavar="RUN",
        help="run names, or a pattern with * for runs not made yet",
    )
    hh.add_argument("--until", metavar="DATE", help="the hold's last day, at most 14 days ahead")
    hh.add_argument("--why", help="what settles it")
    hh.add_argument("--release", action="store_true", help="end the hold")
    gsub = sub.add_parser(
        "gdrive", help="portable google-drive/projects/<repo>/ transport (Colab mount or rclone)"
    ).add_subparsers(dest="gdrive_command", required=True)
    gs = gsub.add_parser("stage", parents=[common], help="print or run stage command to Drive")
    gs.add_argument("local_src", help="local folder of compact shards to stage")
    gs.add_argument("relative", help="path under projects/<repo>/ (e.g. inputs/ds@abc123)")
    gs.add_argument("--remote", help="rclone remote name override (default host or gdrive)")
    gs.add_argument("--dry-run", action="store_true", help="print dry-run command")
    gp = gsub.add_parser("pull", parents=[common], help="print or run pull command from Drive")
    gp.add_argument("relative", help="path under projects/<repo>/ (e.g. runs/my-run)")
    gp.add_argument("local_dst", help="local destination folder")
    gp.add_argument("--remote", help="rclone remote name override (default host or gdrive)")
    gp.add_argument("--dry-run", action="store_true", help="print dry-run command")
    return p


def main(argv: list[str] | None = None) -> int:
    a = build_parser().parse_args(argv)
    repo = Repo.load(a.repo.resolve()) if a.repo else Repo.find()
    if a.command == "gdrive":
        conf = repo.host(a.host)
        target = transports.gdrive_target(repo, conf, a.relative, remote=a.remote)
        if a.gdrive_command == "stage":
            print(transports.gdrive_stage_command(a.local_src, target, dry_run=a.dry_run))
        else:
            print(transports.gdrive_pull_command(target, a.local_dst, dry_run=a.dry_run))
        return 0
    if a.command == "storage":
        return storage.storage(repo, a.host, a.gdrive, a.fix, a.dry_run, a.json, force=a.force)
    if a.command == "places":
        others = [Repo.load(p.resolve()) for p in a.others or []]
        return places.places(repo, others=others)
    if a.command == "host":
        conf = repo.host(a.host)
        sess = Session(repo.state, f"host-{conf.name}-{a.host_command}", conf.remote())
        if a.host_command == "rm":
            return safe_delete.host_rm(sess, conf, a.paths, a.replica_of, a.why, a.dry_run, a.force)
        if a.release:
            return holds.release(sess, conf, a.runs)
        if not (a.until and a.why):
            build_parser().error("host hold takes --until and --why, or --release")
        return holds.set_holds(sess, conf, a.runs, a.until, a.why)
    if a.command == "assets":
        if a.assets_command == "manifest":
            assets.make_manifest(repo, a.name, a.version)
        elif a.assets_command == "push":
            assets.push(repo, a.name, a.version, a.host, a.from_version)
        elif a.assets_command in ("fetch", "publish"):
            return asset_drive.move(repo, a.assets_command, a.name, a.version, a.host)
        elif a.assets_command == "prune":
            print(assets.prune(repo, a.keep, a.host, dry_run=a.dry_run))
        else:
            print(assets.status(repo, a.host))
        return 0
    if a.command == "where":
        values = dict(kv.split("=", 1) for kv in a.set or [])
        return where.where(repo, Path(a.job), values, a.mode, a.json)
    if a.command == "pod":
        conf = repo.host(a.host)
        if not conf.is_runpod:
            build_parser().error(f"{conf.name} is a {conf.kind} host: `pod` is for a runpod host")
        return (
            pods.end_command(repo, conf, a.force)
            if a.pod_command == "end"
            else pods.status(repo, conf)
        )
    if a.command == "queue":
        values = dict(kv.split("=", 1) for kv in a.set or [])
        if a.queue_command == "status":
            return queue_live.status(repo, Path(a.job), values)
        return queue_live.run(repo, Path(a.job), a.host, values)
    if a.command == "new":
        return new.new(repo, a.shape, a.name, a.recipe, a.reads, a.writes, a.dir, a.tier)
    if a.command == "doctor":
        return spec_doctor.doctor(repo, [Path(j) for j in a.jobs])
    if a.command == "trust":
        values = dict(kv.split("=", 1) for kv in a.set or [])
        rejudging = a.words[0] == "rejudge"
        if len(a.words) != (2 if rejudging else 1):
            build_parser().error("trust takes JOB.json, or rejudge JOB.json --run R")
        if rejudging != bool(a.run) or (not rejudging and (a.steps or a.telemetry)):
            build_parser().error("--run, --steps and --telemetry go with rejudge (needs --run)")
        job_file = Path(a.words[-1])
        if rejudging:
            return rejudge.rejudge(
                repo, job_file, values, a.run, steps=a.steps, telemetry=a.telemetry,
                host_core=a.host_core,
            )  # fmt: skip
        key = trust.key_for(repo.root, job_file, values)
        priors = trust.prior_keys_for(repo.root, job_file, values)
        trust.carry_priors(repo.state, key, priors, trust.spec_digest(job_file))
        print(trust.describe(repo.state, key, job_file.name))
        runs = trust_place.runs_behind(trust.load(repo.state)["keys"], key)
        print(f"ran clean on: {', '.join(trust_place.proven_places(repo, runs)) or 'nothing yet'}")
        return 0
    if a.command == "status":
        print(status.status(repo, a.host))
        return 0
    bulk = a.command == "clean" and (a.older_than is not None or a.uv_cache or a.envs)
    if a.command == "clean" and a.job is None and not bulk:
        build_parser().error("clean takes a job file, --older-than, --uv-cache or --envs")
    if a.command == "clean" and a.job is not None and bulk:
        build_parser().error("clean takes a job file OR --older-than/--uv-cache/--envs, not both")
    if bulk:
        rc = 0
        if (here := repo.host(a.host)).is_local and not Path(here.root).is_dir():
            print(f"no job has run on {here.name}: nothing to clean")
            return 0
        if a.older_than:
            rc = retention.clean_old(
                repo, a.older_than, a.host, dry_run=a.dry_run, keep_unproven=a.keep_unproven
            )
        if rc == 0 and (a.envs or a.older_than):
            rc = envs.clean_envs(repo, a.host, dry_run=a.dry_run)
        if rc == 0 and a.older_than:
            rc = input_cache.clean_inputs(repo, a.host, dry_run=a.dry_run)
        if rc == 0 and a.uv_cache:
            rc = retention.clean_uv_cache(repo, a.host, dry_run=a.dry_run)
        return rc
    if a.command == "run" and a.skip_ladder is not None:
        if a.mode != "full" or not a.skip_ladder.strip():
            build_parser().error("--skip-ladder takes a reason and applies to a full run")
    c = _ctx(repo, a)
    if a.command == "run":
        return commands.run(
            c, a.rerun, a.resume, a.nice, a.no_follow, a.skip_ladder, a.keep_session, book=a.book
        )
    if c.conf.is_runpod and not pods.booked(repo, c.host):
        print(f"{c.host}: no pod is booked, so nothing of {c.name} is there")
        return 1
    if a.command == "pull":
        return commands.fetch(c)
    if a.command == "stop":
        return commands.stop(c, a.release)
    return commands.clean(c, a.force)


if __name__ == "__main__":
    sys.exit(main())
