"""Design goal: `clean --older-than` deletes only finished runs past the age that are proven
pulled, lists every other run with the reason, and never touches an active or young one."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_scheduler import LocalShell, spec
from vibes_scheduler.pull import PULLED, host_manifest, manifest_sha
from vibes_scheduler.retention import clean_old, parse_age
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote


def test_parse_age() -> None:
    assert parse_age("7d") == 7 * 1440 and parse_age("36h") == 2160 and parse_age("2w") == 20160
    with pytest.raises(SystemExit):
        parse_age("soon")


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


def test_outputs_declaration() -> None:
    assert spec.outputs_declaration({"outputs_dir": "/h/out"}) == "dir /h/out\n"
    assert spec.outputs_declaration({"outputs_dir": ""}).startswith("elsewhere:")
    assert spec.outputs_declaration({}).startswith("elsewhere:")
    assert spec.outputs_declaration(
        {"outputs_dir": "/q", "outputs_elsewhere": "shared\nqueue"}
    ) == ("elsewhere: shared queue\n")
