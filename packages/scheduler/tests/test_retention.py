"""Design goal: `clean --older-than` applies the age rule (a run past the age goes, pulled or not,
logged with its reason; `--keep-unproven` keeps the proof rule), never touches an active or young
run or one a symlink points into, warns about broken links, and the after-job pass never fails
the job."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_scheduler import LocalShell, spec
from vibes_scheduler.pull import PULLED, host_manifest, manifest_sha
from vibes_scheduler.retention import clean_after_job, clean_old, parse_age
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
    host = quiet_host("proven old marker\n")
    clean_old(world.repo(), "7d", remote=host, dry_run=True)
    assert not any("rm -rf" in c for c in host.calls)
    assert "would remove" in capsys.readouterr().out
    clean_old(world.repo(), "7d", remote=host)
    assert any(c.startswith(f"rm -rf -- {world.host_root}/runs/proven") for c in host.calls)


def quiet_host(listing: str) -> FakeRemote:
    """A host listing `listing`, with no links into any run and none broken."""
    return (
        FakeRemote()
        .reply("squeue -h -o %i", 0, listing)
        .reply("-lname", 0, "")
        .reply("-xtype l", 0, "")
        .reply("rm -rf", 0, "")
    )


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
    host = quiet_host("".join(f"{n} old none\n" for n in folders))
    for name, outs in folders.items():
        listing = ""
        for o, subs in outs.items():
            listing += f"dir {runs}/{name}/out/{o}\n"
            listing += "".join(f"sub {runs}/{name}/out/{o}/{s}\n" for s in subs)
        host.reply(f"cd {runs}/{name} || exit 3", 0, listing)
    # no folder holds a PULLED marker: only the local record can prove it
    host.reply("MANIFEST.sha256", 0, "e3b0  ./r.txt\n").reply("/PULLED 2>/dev/null", 1, "")
    clean_old(world.repo(), "7d", remote=host, keep_unproven=True)
    removed = sorted(c.rsplit("/", 1)[1] for c in host.calls if c.startswith("rm -rf"))
    assert removed == ["full", "pages"]


def test_outputs_declaration() -> None:
    assert spec.outputs_declaration({"outputs_dir": "/h/out"}) == "dir /h/out\n"
    assert spec.outputs_declaration({"outputs_dir": ""}).startswith("elsewhere:")
    assert spec.outputs_declaration({}).startswith("elsewhere:")
    assert spec.outputs_declaration(
        {"outputs_dir": "/q", "outputs_elsewhere": "shared\nqueue"}
    ) == ("elsewhere: shared queue\n")


def test_the_age_rule_deletes_unproven_and_unfinished_with_reasons(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = "gone old none\nstale unfinished none\nlive active -\nnew young none\n"
    host = quiet_host(listing)
    clean_old(world.repo(), "7d", remote=host)
    removed = sorted(c.rsplit("/", 1)[1] for c in host.calls if c.startswith("rm -rf"))
    assert removed == ["gone", "stale"]
    out = capsys.readouterr().out
    assert "no pull proof (age rule)" in out and "unfinished and untouched" in out
    assert not any("OUTPUTS" in c for c in host.calls)  # the rule needs no proof lookup


def test_keep_unproven_keeps_the_proof_rule(world) -> None:  # type: ignore[no-untyped-def]
    host = quiet_host("stale unfinished none\n")
    clean_old(world.repo(), "7d", remote=host, keep_unproven=True)
    assert not any(c.startswith("rm -rf") for c in host.calls)


def test_a_run_something_links_into_is_kept(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = quiet_host("gone old none\nfree old none\n")
    host.reply(f"{world.host_root}/runs/gone/*", 0, "/elsewhere/documents-release\n")
    clean_old(world.repo(), "7d", remote=host)
    removed = [c.rsplit("/", 1)[1] for c in host.calls if c.startswith("rm -rf")]
    assert removed == ["free"]
    out = capsys.readouterr().out
    assert "a product lives in this run" in out and "/elsewhere/documents-release" in out


def test_broken_links_are_a_warning_after_a_pass(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = quiet_host("gone old none\n").reply("-xtype l", 0, "/h/stage/dead\n")
    assert clean_old(world.repo(), "7d", remote=host) == 0
    assert "WARNING: 1 broken link(s)" in capsys.readouterr().out
    assert "git-v0" in [c for c in host.calls if "-xtype l" in c][0]  # uv git checkouts skipped


def test_the_after_job_pass_uses_the_host_retention_and_never_fails(world, capsys) -> None:  # type: ignore[no-untyped-def]
    assert world.repo().host(None).retention == "7d"
    host = quiet_host("gone old none\n")
    clean_after_job(world.repo(), None, host)
    assert any(c.startswith("rm -rf") for c in host.calls)
    clean_after_job(world.repo(), None, FakeRemote())  # nothing answers: said, not raised
    assert "retention pass after the job skipped" in capsys.readouterr().out
