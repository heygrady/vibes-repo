"""Pulling outputs home, every file checked against the sha256 the host computed.

Four pullers, each idempotent and each safe to repeat: `pull_dir` (one folder, manifest checked,
placed by rename), `pull_pages` (finished parts that hold the job's `page_marker`, as they appear),
`sync_outputs` (every folder that holds the `done_marker`), `pull_top_files` (plain files at the
top of `outputs_dir`). `write_asset_record` tags a pull folder for the storage policy.
"""

from __future__ import annotations

import hashlib
import json
import shlex
import shutil
import subprocess
import tarfile
import tempfile
import time
import uuid
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from . import processes
from .holds import stop_if_held
from .log import say
from .repo import PullRecord
from .ssh import Session
from .transfer import sha256_file

PULLED = (
    "PULLED"  # the host-side proof of a verified pull; excluded from the manifest it vouches for
)
# NVIDIA's compile cache lands in a job's outputs when its HOME is there: 100 MB a run, no result
NOT_RESULTS = "! -path '*/.nv/*'"
NO_CACHES = "--exclude=.nv"
# A trial proves a job; the model it leaves is thrown away. Only files this large: a tiny `.pt`
# is a result (a threshold, a vocabulary), not weights.
WEIGHTS = ("*.safetensors", "*.pt", "*.pth", "*.ckpt", "pytorch_model*.bin")
WEIGHTS_OVER = "+1M"


def host_manifest(sess: Session, remote_dir: str) -> str | None:
    """The sha256 manifest of a folder on the host (`sha256  path` lines), or None when the host
    could not answer. Written into the folder as MANIFEST.sha256."""
    rc, manifest = sess.run(
        f"cd {shlex.quote(remote_dir)} && "
        f"find . -type f ! -name MANIFEST.sha256 ! -path ./{PULLED} {NOT_RESULTS} -print0 | "
        # -r: a folder with no files yet gets an empty manifest; without it sha256sum reads
        # stdin and lists a file named "-"
        f"sort -z | xargs -0 -r sha256sum > MANIFEST.sha256 && cat MANIFEST.sha256",
        600,
    )
    return manifest if rc == 0 else None


def manifest_sha(manifest: str) -> str:
    """The digest a PULLED marker holds: sha256 of the host manifest text, one line per file."""
    return hashlib.sha256(("\n".join(manifest.splitlines()) + "\n").encode()).hexdigest()


def mark_pulled(sess: Session, remote_dir: str, manifest: str) -> None:
    """Leave durable proof on the host that this folder was pulled and verified: a PULLED file
    holding the manifest's sha256. `clean` trusts it while the folder still matches that digest,
    so the proof outlives the local session record and the pull copy's lease."""
    sess.run(
        f"printf '%s\\n' {manifest_sha(manifest)} > {shlex.quote(remote_dir + '/' + PULLED)}", 60
    )


def mark_run_pulled(sess: Session, remote_run: str) -> None:
    """The run-level PULLED: written when a whole pull finished with nothing failed or missing.
    Holds the sha256 of the output folders' own markers (what `clean --older-than` reads)."""
    sess.run(
        f"cd {shlex.quote(remote_run)} && {{ cat */{PULLED} 2>/dev/null || true; }} | sha256sum | "
        f"cut -d' ' -f1 > {PULLED}",
        60,
    )


def pulled_on_host(sess: Session, remote_dir: str) -> bool:
    """True when the host's PULLED marker matches the folder's current manifest."""
    manifest = host_manifest(sess, remote_dir)
    if manifest is None:
        return False
    rc, held = sess.run(f"cat {shlex.quote(remote_dir + '/' + PULLED)} 2>/dev/null", 30)
    return rc == 0 and held.strip() == manifest_sha(manifest)


def drops_weights(job: dict[str, Any], mode: str, remote_run: str) -> bool:
    """True for a smoke or burn-in whose outputs sit inside its own run folder, unless the spec
    says `keep_trial_weights`. An `outputs_dir` anywhere else may hold another run's model."""
    out = str(job.get("outputs_dir") or "")
    own = out.startswith(remote_run + "/") and ".." not in out.split("/")
    return mode != "full" and own and not job.get("keep_trial_weights")


def drop_weights(sess: Session, job: dict[str, Any], folders: list[str]) -> None:
    """Delete a trial's model weights on the host, in these finished folders under `outputs_dir`,
    before they are hashed and pulled: 12 GiB of them reached one Mac in three days (2026-12-25).
    Links are never followed. No-op unless `Ctx` marked the job (`drops_weights`)."""
    if not job.get("drop_weights") or not folders:
        return
    names = " -o ".join(f"-name {shlex.quote(w)}" for w in WEIGHTS)
    where = " ".join(shlex.quote(f"./{f}") for f in folders)
    rc, gone = sess.run(
        f"cd {shlex.quote(job['outputs_dir'])} && {{ {stop_if_held()}"
        f"find {where} -type f \\( {names} \\) -size {WEIGHTS_OVER} -print -delete; }}",
        120,
    )
    if rc != 0:
        say("a trial's weights could not be dropped on the host; they are pulled with the rest")
    elif gone.split():
        say(f"trial: dropped {len(gone.splitlines())} weight file(s) on the host "
            "(`keep_trial_weights` keeps them)")  # fmt: skip


def held_locally(local_dir: Path, manifest: str) -> bool:
    """True when `local_dir` is a verified pull whose manifest equals the host's."""
    held = local_dir / "MANIFEST.sha256"
    if not (local_dir / ".verified").is_file() or not held.is_file():
        return False
    if held.read_text().splitlines() != manifest.splitlines():
        return False
    for line in manifest.splitlines():
        digest, _, relative = line.partition("  ")
        path = local_dir / relative
        if not path.is_file() or sha256_file(path) != digest:
            return False
    return True


def set_aside(local_dir: Path, incoming: Path) -> None:
    """Clear `local_dir` for a verified incoming copy without losing a file: when every local file
    is also in the incoming copy, the old folder is removed (each file is replaced); when it holds
    files the incoming copy lacks, it is renamed beside itself to `<name>.before-pull-<stamp>` and
    said out loud. A pull never deletes what it did not bring (2026-12-17: a gap-fill run pulled
    into a folder that held earlier runs' pages, and the replace deleted ~12,000 of them)."""
    theirs = {p.relative_to(incoming) for p in incoming.rglob("*") if p.is_file()}
    bookkeeping = (".verified", "PULLED")
    extra = [
        p
        for p in local_dir.rglob("*")
        if p.is_file() and p.name not in bookkeeping and p.relative_to(local_dir) not in theirs
    ]
    if not extra:
        shutil.rmtree(local_dir)
        return
    aside = local_dir.with_name(f"{local_dir.name}.before-pull-{time.strftime('%Y%m%d-%H%M%S')}")
    local_dir.rename(aside)
    say(
        f"warning: {local_dir} held {len(extra)} file(s) the pulled copy lacks "
        f"(e.g. {extra[0].relative_to(local_dir)}); kept the old folder as {aside.name}"
    )


def pull_dir(sess: Session, remote_dir: str, local_dir: Path) -> bool:
    """Download one remote folder with a sha256 manifest check, then place it at `local_dir`.
    Idempotent: an existing verified copy of the same files (same manifest) is kept; another
    run's copy is replaced only when the pulled copy holds all of its files, else it is set
    aside (`set_aside`). The temporary folder sits beside the destination, so a download bound
    for another volume never lands on the internal disk, and the verified copy moves by rename."""
    manifest = host_manifest(sess, remote_dir)
    if manifest is None:
        say(f"manifest on the host failed for {remote_dir}")
        return False
    if held_locally(local_dir, manifest):
        mark_pulled(sess, remote_dir, manifest)
        return True
    local_dir.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=".vibes-scheduler-", dir=local_dir.parent))
    try:
        archive = tmp / "dl.tar"
        with archive.open("wb") as sink:  # streamed to disk, never held in memory
            proc = processes.runner.run(
                sess.remote.argv(f"tar -C {shlex.quote(remote_dir)} {NO_CACHES} -cf - ."),
                stdout=sink,
                stdin=subprocess.DEVNULL,
                timeout=3600,
            )
        if proc.returncode != 0:
            say(f"download of {remote_dir} failed")
            return False
        with tarfile.open(archive) as tf:
            tf.extractall(tmp / "x", filter="data")
        archive.unlink()
        bad = total = 0
        for line in (tmp / "x" / "MANIFEST.sha256").read_text().splitlines():
            digest, _, rel = line.partition("  ")
            total += 1
            if sha256_file(tmp / "x" / rel) != digest:
                bad += 1
                say(f"sha256 MISMATCH {rel}")
        if bad:
            return False
        if local_dir.exists():
            set_aside(local_dir, tmp / "x")
        (tmp / "x").rename(local_dir)
        (local_dir / ".verified").write_text(f"{total} files sha256-verified\n")
        mark_pulled(sess, remote_dir, manifest)
        say(f"downloaded {remote_dir} -> {local_dir} ({total} files verified)")
        return True
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def host_pages(sess: Session, job: dict[str, Any]) -> set[str] | None:
    """The finished pages on the host (`page_depth` levels under `outputs_dir`, holding the
    job's `page_marker`); empty for a job with no marker, None when the host could not answer."""
    marker = job.get("page_marker")
    out = job.get("outputs_dir")
    if not marker or not out:
        return set()
    depth = int(job.get("page_depth", 2)) + 1
    rc, listing = sess.run(
        f"cd {shlex.quote(out)} 2>/dev/null && "
        f"find . -mindepth {depth} -maxdepth {depth} -name {shlex.quote(marker)} "
        "| sed 's|/[^/]*$||'",
        60,
    )
    if rc != 0:
        return None
    return {line[2:] for line in listing.splitlines() if line.startswith("./")}


def unpulled_pages(sess: Session, job: dict[str, Any], local_root: Path) -> list[str]:
    """Finished pages on the host with no copy (marker file) under `local_root`, sorted."""
    marker = job.get("page_marker")
    ready = host_pages(sess, job) if marker else set()
    return sorted(page for page in ready or () if not (local_root / page / str(marker)).is_file())


def pull_pages(sess: Session, job: dict[str, Any], local_root: Path) -> int:
    """Pull finished pages as they appear: folders `page_depth` levels under `outputs_dir`
    (default 2, `<source>/<page>/`; 1 for a train job's `fold-N/`) whose `page_marker` file
    exists. New pages travel in one tar stream with a sha256 manifest made on the host; each is
    verified, then moved to the same path under `local_root`. Returns the number pulled."""
    marker = job.get("page_marker")
    ready = host_pages(sess, job)
    if not marker or ready is None:
        return 0
    out = job.get("outputs_dir")
    if not out:
        return 0
    have = set(sess.get("pulled_pages", []))
    # A saved name cannot stand in for a checkpoint removed locally.
    have -= {page for page in ready & have if not (local_root / page / marker).is_file()}
    new = sorted(ready - have)[:1000]
    if not new:
        return 0
    drop_weights(sess, job, new)
    # one name per pull: two pulls on one host at once (two jobs, two sessions) must not share
    # the page list or the digest file (a fixed /tmp list did, and pulled the other job's pages)
    token = uuid.uuid4().hex[:12]
    lst, sha = f"/tmp/vibes-scheduler-pull.{token}.list", f".vibes-scheduler-pull.{token}.sha"
    sess.remote.send(f"cat > {lst}", ("\n".join(new) + "\n").encode())
    remote = (
        f"cd {shlex.quote(out)} && cat {lst} | xargs -I{{}} find {{}} -type f {NOT_RESULTS} | "
        f"sort | xargs sha256sum > {sha} && tar {NO_CACHES} -cf - -T {lst} {sha}; rc=$?; "
        f"rm -f {sha} {lst}; exit $rc"
    )
    tmp = Path(tempfile.mkdtemp(prefix="vibes-scheduler-pages-"))
    try:
        archive = tmp / "pages.tar"
        with archive.open("wb") as sink:
            proc = processes.runner.run(
                sess.remote.argv(remote), stdout=sink, stdin=subprocess.DEVNULL, timeout=900
            )
        if proc.returncode != 0:
            say("page pull failed; will retry")
            return 0
        with tarfile.open(archive) as tf:
            tf.extractall(tmp / "x", filter="data")
        bad: set[str] = set()
        for line in (tmp / "x" / sha).read_text().splitlines():
            digest, _, rel = line.partition("  ")
            if sha256_file(tmp / "x" / rel) != digest:
                bad.add(str(Path(rel).parent))
        pulled = [page for page in new if page not in bad]
        for page in pulled:
            dest = local_root / page
            dest.parent.mkdir(parents=True, exist_ok=True)
            if dest.exists():
                shutil.rmtree(dest)
            shutil.move(str(tmp / "x" / page), dest)
        if bad:
            say(f"sha256 MISMATCH on {len(bad)} page(s); will retry them")
        sess["pulled_pages"] = sorted(have | set(pulled))
        return len(pulled)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def sync_outputs(sess: Session, job: dict[str, Any], local_root: Path, final: bool = False) -> int:
    """Pull every finished output folder (one with the job's `done_marker` file); returns how
    many could not be pulled this time (a lost connection or a missing declared output counts).

    `final=True` (the job is over) pulls every folder, marked or not: a missing marker must never
    cost finished work (2026-10-18: 723 pages were lost to a marker bug). The job's `outputs`
    (folder names under `outputs_dir`) are declared: a final pass pulls each, sha-verified, and a
    declared folder the host does not hold is a failure, said out loud."""
    out = job.get("outputs_dir")
    if not out:
        return 0  # outputs live elsewhere: nothing to pull here
    marker = job.get("done_marker", "DONE")
    test = "true" if final else f'test -f "${{d}}{marker}"'
    rc, listing = sess.run(
        f'cd {shlex.quote(out)} 2>/dev/null && for d in */; do [ -d "$d" ] || continue; '
        f"  {test} && echo ${{d%/}}; done; true"
    )
    failed = 1 if rc in (124, 255) else 0
    names = listing.split()
    if final:
        for declared in job.get("outputs", []):
            if sess.run(f"test -d {shlex.quote(out + '/' + declared)}")[0] != 0:
                say(f"declared output {declared!r} is not under {out} on the host")
                failed += 1
            elif declared not in names:
                names.append(declared)
    synced = set(sess.get("synced", []))
    for name in names:
        if name in synced and not final:
            continue
        drop_weights(sess, job, [name])
        if pull_dir(sess, f"{out}/{name}", local_root / name):
            synced.add(name)
            sess["synced"] = sorted(synced)
        else:
            failed += 1
    return failed


def pull_top_files(sess: Session, job: dict[str, Any], local_root: Path) -> list[str]:
    """Pull the plain files at the top of the job's `outputs_dir` (a train job's `DONE` and
    `job.json`), which the folder and page pullers never visit: they travel in one tar stream, each
    checked against the sha256 the host computed and written atomically. Returns the names pulled,
    sorted; a file already held with the same digest is skipped."""
    out = job.get("outputs_dir")
    return pull_files(sess, out, "-maxdepth 1", local_root)[0] if out else []


def pull_files(sess: Session, out: str, which: str, local_root: Path) -> tuple[list[str], int]:
    """Pull the files under `out` that the `find` tests `which` name, to the same paths under
    `local_root`, in one tar stream checked against the host's sha256; returns the names pulled
    and how many failed (a listing the host could not make is one)."""
    rc, listing = sess.run(
        f"cd {shlex.quote(out)} 2>/dev/null && find . {which} -type f -print0 | "
        "xargs -0 -r sha256sum"
    )
    if rc != 0:
        return [], 1
    wanted: dict[str, str] = {}
    for line in listing.splitlines():
        digest, _, rel = line.partition("  ")
        name = Path(rel).as_posix()
        dest = local_root / name
        if not (dest.exists() and sha256_file(dest) == digest):
            wanted[name] = digest
    if not wanted:
        return [], 0
    pulled = _stream(sess, out, wanted, local_root)
    for name in sorted(set(wanted) - set(pulled)):
        say(f"output {name}: download failed or sha256 mismatch; left on the host")
    return sorted(pulled), len(wanted) - len(pulled)


def _stream(sess: Session, out: str, wanted: dict[str, str], local_root: Path) -> list[str]:
    """The `wanted` files (name -> sha256) over one connection; each is placed only when its
    digest matches. A stream that breaks keeps what arrived whole."""
    lst = f"/tmp/vibes-scheduler-pull.{uuid.uuid4().hex[:12]}.list"
    sess.remote.send(f"cat > {lst}", "".join(f"./{n}\n" for n in sorted(wanted)).encode())
    command = f"cd {shlex.quote(out)} && tar -cf - -T {lst}; rc=$?; rm -f {lst}; exit $rc"
    local_root.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=".vibes-scheduler-", dir=local_root))
    pulled: list[str] = []
    try:
        archive = tmp / "files.tar"
        with archive.open("wb") as sink:
            processes.runner.run(
                sess.remote.argv(command), stdout=sink, stdin=subprocess.DEVNULL, timeout=3600
            )  # a file that changed makes tar exit 1: each digest decides
        try:
            with tarfile.open(archive) as tf:
                for member in tf:
                    name = member.name.removeprefix("./")
                    source = tf.extractfile(member) if member.isfile() else None
                    if name not in wanted or source is None:
                        continue
                    part = tmp / "one"
                    with part.open("wb") as fh:
                        shutil.copyfileobj(source, fh)
                    if sha256_file(part) == wanted[name]:
                        (local_root / name).parent.mkdir(parents=True, exist_ok=True)
                        part.replace(local_root / name)
                        pulled.append(name)
        except (tarfile.TarError, OSError) as e:
            say(f"download from {out} broke off: {type(e).__name__}: {e}")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return pulled


def write_asset_record(
    record: PullRecord, repo_root: Path, repo_name: str, local_root: Path,
    job: dict[str, Any], today: date | None = None,
) -> bool:  # fmt: skip
    """Write `asset.json` (designation and a lease) in a pull folder directly under the repo's
    `workRoot`. Never overwrites one; a folder elsewhere is left alone, its owner tags it.
    Returns True when it wrote."""
    work = (repo_root / record.work_root).resolve()
    if local_root.resolve().parent != work:
        return False
    path = local_root / "asset.json"
    if path.exists():
        return False
    local_root.mkdir(parents=True, exist_ok=True)
    until = (today or date.today()) + timedelta(days=record.lease_days)
    body = {
        "designation": record.designation,
        "owner": f"{job.get('repo') or repo_name}, {job.get('track') or 'rented-gpu'} track",
        "purpose": f"scheduler job {job['name']}: pulled outputs",
        "lease": {
            "who": "vibes-scheduler pull",
            "why": "job output; the doctor decides at expiry",
            "until": until.isoformat(),
        },
    }
    path.write_text(json.dumps(body, indent=2) + "\n")
    return True
