"""Design goal: `clean --older-than` deletes only finished runs past the age that are proven
pulled, lists every other run with the reason, and never touches an active or young one."""

from __future__ import annotations

import json
import os
import time
from pathlib import Path

import pytest
from vibes_scheduler import LocalShell, spec
from vibes_scheduler.pull import PULLED, host_manifest, manifest_sha
from vibes_scheduler.retention import clean_old, parse_age
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote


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
    return run


def test_parse_age() -> None:
    assert parse_age("7d") == 7 * 1440 and parse_age("36h") == 2160 and parse_age("2w") == 20160
    with pytest.raises(SystemExit):
        parse_age("soon")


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
    assert clean_old(world.repo(), "7d", remote=LocalShell()) == 0
    out = capsys.readouterr().out
    assert not gone.exists() and not recorded.exists()
    assert unproven.exists() and unfinished.exists() and young.exists() and active.exists()
    assert "not deleted: unproven" in out and "not deleted: unfinished" in out


def test_a_queued_run_is_kept_even_with_done_and_marker(world) -> None:  # type: ignore[no-untyped-def]
    run = make_run(world.host_root, "requeued", marker=True, slurm="42")
    (world.bin / "squeue").write_text("#!/bin/bash\necho 42\n")
    clean_old(world.repo(), "7d", remote=LocalShell())
    assert run.exists()


def test_an_unreadable_queue_deletes_nothing(world) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("squeue -h -o %i", 4, "")  # the listing script exits 4
    with pytest.raises(SystemExit):
        clean_old(world.repo(), "7d", remote=host)
    assert len(host.calls) == 1 and "find" in host.calls[0]  # the listing, then nothing


def test_dry_run_deletes_nothing(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("squeue -h -o %i", 0, "proven old marker\n").reply("rm -rf", 0, "")
    clean_old(world.repo(), "7d", remote=host, dry_run=True)
    assert not any("rm -rf" in c for c in host.calls)
    assert "would remove" in capsys.readouterr().out
    clean_old(world.repo(), "7d", remote=host)
    assert f"rm -rf -- {world.host_root}/runs/proven" in host.calls[-1]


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


def record(world, name: str, **data: object) -> None:  # type: ignore[no-untyped-def]
    state = world.repo_root / ".local" / "state"
    state.mkdir(parents=True, exist_ok=True)
    (state / f"host-box-{name}.json").write_text(json.dumps(data))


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
    clean_old(world.repo(), "7d", remote=LocalShell())
    out = capsys.readouterr().out
    assert not ok.exists() and partial.exists() and changed.exists()
    assert "not deleted: partial" in out and "b" in out.split("not deleted: partial")[1]


def test_a_record_must_cover_every_output_folder(world) -> None:  # type: ignore[no-untyped-def]
    runs = world.host_root / "runs"
    folders = {  # each old finished run's output folders on the host, with their page folders
        "mismatch": {"marker22": []},
        "some": {"a": [], "b": []},
        "full": {"a": [], "b": []},
        "pages": {"src": ["p1", "p2"]},
        "halfpages": {"src": ["p1", "p2"]},
    }
    record(world, "mismatch", synced=["balanced"])
    record(world, "some", synced=["a"])
    record(world, "full", synced=["a", "b"])
    record(world, "pages", pulled_pages=["src/p1", "src/p2"])
    record(world, "halfpages", pulled_pages=["src/p1"])
    host = FakeRemote().reply("squeue -h -o %i", 0, "".join(f"{n} old none\n" for n in folders))
    for name, outs in folders.items():
        listing = ""
        for o, subs in outs.items():
            listing += f"dir {runs}/{name}/out/{o}\n"
            listing += "".join(f"sub {runs}/{name}/out/{o}/{s}\n" for s in subs)
        host.reply(f"cd {runs}/{name} || exit 3", 0, listing)
    # no folder holds a PULLED marker: only the local record can prove it
    host.reply("MANIFEST.sha256", 0, "e3b0  ./r.txt\n").reply("/PULLED 2>/dev/null", 1, "")
    host.reply("rm -rf", 0)
    clean_old(world.repo(), "7d", remote=host)
    removed = sorted(c.rsplit("/", 1)[1] for c in host.calls if c.startswith("rm -rf"))
    assert removed == ["full", "pages"]


def test_a_run_whose_outputs_live_elsewhere_is_removable(world) -> None:  # type: ignore[no-untyped-def]
    chunk = make_run(world.host_root, "bg-chunk")
    (chunk / "OUTPUTS").write_text(spec.outputs_declaration({"outputs_elsewhere": "queue"}))
    young = make_run(world.host_root, "bg-young", days=1)
    (young / "OUTPUTS").write_text(spec.outputs_declaration({"outputs_elsewhere": "queue"}))
    named_only = make_run(world.host_root, "bg-no-file")  # a name prefix proves nothing
    clean_old(world.repo(), "7d", remote=LocalShell())
    assert not chunk.exists() and young.exists() and named_only.exists()


def test_outputs_declaration() -> None:
    assert spec.outputs_declaration({"outputs_dir": "/h/out"}) == "dir /h/out\n"
    assert spec.outputs_declaration({"outputs_dir": ""}).startswith("elsewhere:")
    assert spec.outputs_declaration({}).startswith("elsewhere:")
    assert spec.outputs_declaration(
        {"outputs_dir": "/q", "outputs_elsewhere": "shared\nqueue"}
    ) == ("elsewhere: shared queue\n")
