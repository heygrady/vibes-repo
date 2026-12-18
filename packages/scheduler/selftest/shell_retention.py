"""Design goal: `clean --older-than` deletes only finished runs past the age that are proven
pulled, lists every other run with the reason, and never touches an active or young one."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

from vibes_scheduler import LocalShell, spec
from vibes_scheduler.pull import PULLED, host_manifest, manifest_sha
from vibes_scheduler.retention import clean_old
from vibes_scheduler.ssh import Session


def make_run(root: Path, name: str, *, done: bool = True, marker: bool = False, days: float = 10,
             slurm: str | None = None) -> Path:  # fmt: skip
    run = root / "runs" / name
    run.mkdir(parents=True)
    if done:
        (run / "DONE").write_text("0\n")
        old = time.time() - days * 86400
        os.utime(run / "DONE", (old, old))
    if marker:
        (run / "PULLED").write_text("abc\n")
    if slurm:
        (run / "SLURM_JOB").write_text(slurm)
    if not done:  # an unfinished run past the age: nothing in it has moved since
        old = time.time() - days * 86400
        for p in (run, *run.iterdir()):
            os.utime(p, (old, old))
    return run


def test_only_old_finished_proven_runs_go(world, capsys) -> None:  # type: ignore[no-untyped-def]
    h = world.host_root
    gone = make_run(h, "proven", marker=True)
    recorded = make_run(h, "recorded")
    (recorded / "out" / "part-1").mkdir(parents=True)
    (world.repo_root / ".local" / "state").mkdir(parents=True, exist_ok=True)
    (world.repo_root / ".local/state/host-box-recorded.json").write_text(
        json.dumps({"synced": ["part-1"]})
    )
    unproven = make_run(h, "unproven")
    unfinished = make_run(h, "unfinished", done=False, marker=True)
    young = make_run(h, "young", days=1, marker=True)
    active = make_run(h, "active", done=False, marker=True, slurm="42")
    squeue = world.bin / "squeue"
    squeue.write_text("#!/bin/bash\necho 42\n")  # job 42 is queued
    assert clean_old(world.repo(), "7d", remote=LocalShell(), keep_unproven=True) == 0
    out = capsys.readouterr().out
    assert not gone.exists() and not recorded.exists()
    assert unproven.exists() and unfinished.exists() and young.exists() and active.exists()
    assert "not deleted: unproven" in out and "not deleted: unfinished" in out


def test_the_age_rule_on_a_real_shell(world, capsys) -> None:  # type: ignore[no-untyped-def]
    h = world.host_root
    unproven = make_run(h, "unproven")
    stale = make_run(h, "stale", done=False)
    alive = make_run(h, "alive", done=False)
    (alive / "PID").write_text(f"{os.getpid()}\n")
    linked = make_run(h, "linked")
    (h / "stage").mkdir()
    (h / "stage" / "release").symlink_to(linked / "out")
    (h / "stage" / "dead").symlink_to(h / "nowhere")
    old = time.time() - 10 * 86400
    for d in (stale, alive):
        for p in (d, *d.iterdir()):
            os.utime(p, (old, old))
    (world.bin / "squeue").write_text("#!/bin/bash\n")
    assert clean_old(world.repo(), "7d", remote=LocalShell()) == 0
    out = capsys.readouterr().out
    assert not unproven.exists() and not stale.exists()
    assert alive.exists() and linked.exists()
    assert "a product lives in this run" in out  # (-xtype is GNU find: the host's, not macOS's)


def test_a_queued_run_is_kept_even_with_done_and_marker(world) -> None:  # type: ignore[no-untyped-def]
    run = make_run(world.host_root, "requeued", marker=True, slurm="42")
    (world.bin / "squeue").write_text("#!/bin/bash\necho 42\n")
    clean_old(world.repo(), "7d", remote=LocalShell(), keep_unproven=True)
    assert run.exists()


def output(run: Path, name: str, *, marker: bool = False, subs: tuple[str, ...] = ()) -> Path:
    folder = run / "out" / name
    folder.mkdir(parents=True)
    (folder / "r.txt").write_text("result\n")
    for sub in subs:
        (folder / sub).mkdir()
        (folder / sub / "p.txt").write_text(sub)
    if marker:
        manifest = host_manifest(
            Session(Path("/nonexistent-state"), "x", LocalShell()), str(folder)
        )
        (folder / PULLED).write_text(manifest_sha(manifest or "") + "\n")
    return folder


def test_nested_output_markers_prove_the_run(world, capsys) -> None:  # type: ignore[no-untyped-def]
    ok = make_run(world.host_root, "nested")
    output(ok, "a", marker=True)
    output(ok, "b", marker=True)
    partial = make_run(world.host_root, "partial")
    output(partial, "a", marker=True)
    output(partial, "b")
    changed = make_run(world.host_root, "changed")
    folder = output(changed, "a", marker=True)
    (folder / "late.txt").write_text("new file after the pull\n")
    clean_old(world.repo(), "7d", remote=LocalShell(), keep_unproven=True)
    out = capsys.readouterr().out
    assert not ok.exists() and partial.exists() and changed.exists()
    assert "not deleted: partial" in out and "b" in out.split("not deleted: partial")[1]


def test_a_run_whose_outputs_live_elsewhere_is_removable(world) -> None:  # type: ignore[no-untyped-def]
    chunk = make_run(world.host_root, "bg-chunk")
    (chunk / "OUTPUTS").write_text(spec.outputs_declaration({"outputs_elsewhere": "queue"}))
    young = make_run(world.host_root, "bg-young", days=1)
    (young / "OUTPUTS").write_text(spec.outputs_declaration({"outputs_elsewhere": "queue"}))
    named_only = make_run(world.host_root, "bg-no-file")  # a name prefix proves nothing
    clean_old(world.repo(), "7d", remote=LocalShell(), keep_unproven=True)
    assert not chunk.exists() and young.exists() and named_only.exists()
