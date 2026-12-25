"""Design goal: `clean --older-than` applies the age rule (a run past the age goes, pulled or not,
logged with its reason; `--keep-unproven` keeps the proof rule), never touches an active or young
run or one a symlink points into, warns about broken links, and the after-job pass never fails
the job."""

from __future__ import annotations

import json
import os

import pytest
from vibes_scheduler import spec
from vibes_scheduler.retention import clean_after_job, clean_old, parse_age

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
    host = quiet_host(row("proven", m="marker", **LISTED), world.host_root, "proven")
    clean_old(world.repo(), "7d", remote=host, dry_run=True)
    assert not any("rm -rf" in c for c in host.calls)
    assert "would remove" in capsys.readouterr().out
    clean_old(world.repo(), "7d", remote=host)
    assert any(c.startswith(f"rm -rf -- {world.host_root}/runs/proven") for c in host.calls)


def quiet_host(listing: str, root: object = None, names: str = "") -> FakeRemote:
    """A host listing `listing`, with no links into any run and none broken; `du` finds each of
    `names` under `root/runs`."""
    sizes = "".join(f"4\t{root}/runs/{n}\n" for n in names.split())
    return (
        FakeRemote()
        .reply("squeue -h -o %i", 0, listing)
        .reply("-type l -exec", 0, "")
        .reply("-name HOLD", 0, "")
        .reply("du -sk", 0, sizes)
        .reply("! -type d", 0, "")
        .reply("-xtype l", 0, "")
        .reply("mktemp", 0, "")
        .reply("rm -rf", 0, "")
    )


def removed_of(host: FakeRemote) -> list[str]:
    """The run names the pass deleted."""
    deleted = [c for c in host.calls if "rm -rf" in c]
    return sorted(c.split("rm -rf -- ")[1].split()[0].rsplit("/", 1)[1]
                  for line in deleted for c in line.split("; ") if "rm -rf -- " in c)  # fmt: skip


def row(name: str, **more: object) -> str:
    """One listing line as `list_runs` prints it, seen at time 1000000."""
    f = {"state": "young", "m": "none", "mode": "-", "code": "0", "done": "-", "filed": "-",
         "quiet": "-", "sole": "-", "warned": "-", **more}  # fmt: skip
    return " ".join([name, *(str(f[k]) for k in f), "1000000"]) + "\n"


DAY = 86400
NOW = 1_000_000
LISTED = {"state": "old", "warned": NOW - 2 * DAY}  # past the age, listed two days ago


def test_a_practice_run_goes_after_a_day_or_once_the_full_run_is_green(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = (
        row("a-smoke", mode="smoke", done=NOW - 2 * DAY)  # ended two days ago
        + row("b-burnin", mode="burnin", done=NOW - 3600)  # an hour ago, full not run
        + row("c-smoke", mode="smoke", done=NOW - 3600)  # full `c` finished green after it
        + row("c", mode="full", done=NOW - 60)
        + row("d-smoke", mode="smoke", done=NOW - 60)  # run again after `d`: kept
        + row("d", mode="full", done=NOW - 3600)
        + row("e-smoke", mode="smoke", done=NOW - 3600)  # `e` failed
        + row("e", mode="full", code="1", done=NOW - 60)
        + row("f-smoke", code="-", quiet="quiet")  # no MODE, no DONE, silent for a day
        + "g-smoke active -\n"
        + row("h-smoke", mode="full", done=NOW - 2 * DAY)  # a full run of a job so named
    )
    host = quiet_host(listing, world.host_root, "a-smoke c-smoke f-smoke")
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["a-smoke", "c-smoke", "f-smoke"]
    out = capsys.readouterr().out
    assert "scratch 1d after it ended" in out and "the full run c has finished green" in out


def test_a_full_run_goes_three_days_after_its_drive_receipt(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = (
        row("onDrive", mode="full", filed=NOW - 4 * DAY)
        + row("fresh", mode="full", filed=NOW - DAY)
        + row("failed", mode="full", code="1", filed=NOW - 4 * DAY)
        + row("pulled", mode="full", m="marker", done=NOW - 4 * DAY)  # a Mac copy is no filing
        + row("only", mode="smoke", done=NOW - 4 * DAY, sole="sole")
    )
    host = quiet_host(listing, world.host_root, "onDrive")
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["onDrive"]
    out = capsys.readouterr().out
    assert "results filed (a Drive receipt) more than 3d ago" in out
    assert "only: its asset.json says keep, or only copy here" in out


def test_a_run_with_no_copy_on_drive_is_listed_a_day_before_it_goes(world, capsys) -> None:  # type: ignore[no-untyped-def]
    path = world.repo_root / "hosts.json"
    hosts = json.loads(path.read_text())
    hosts["hosts"]["box"]["rclone_remote"] = "gdrive"
    path.write_text(json.dumps(hosts))
    listing = (
        row("new", state="old", m="marker")
        + row("recent", state="old", warned=NOW - 3600)
        + row("due", **LISTED)
        + row("filed", state="old", code="1", filed=NOW - 9 * DAY)
    )
    host = quiet_host(listing, world.host_root, "due filed")
    clean_old(world.repo(), "7d", remote=host, dry_run=True)
    assert not any("mktemp" in c for c in host.calls)  # a dry run starts no wait
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["due", "filed"]
    marks = [c for c in host.calls if "NO_DRIVE_COPY" in c and "mktemp" in c]
    assert len(marks) == 1 and f"{world.host_root}/runs/new/" in marks[0]  # once
    out = capsys.readouterr().out
    assert "no copy on Drive: new" in out and "no copy on Drive: recent" in out
    assert "rclone copy out 'gdrive:projects/fixture/runs/RUN'" in out
    assert "drive/RECEIPT.json" in out and "host hold RUN" in out


def test_the_early_ages_are_host_settings(world) -> None:  # type: ignore[no-untyped-def]
    path = world.repo_root / "hosts.json"
    hosts = json.loads(path.read_text())
    hosts["hosts"]["box"] |= {"trial_retention": "3d", "filed_retention": "6d"}
    path.write_text(json.dumps(hosts))
    listing = row("a-smoke", mode="smoke", done=NOW - 2 * DAY) + row(
        "b", mode="full", filed=NOW - 4 * DAY
    )
    host = quiet_host(listing)
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == [] and "-mmin -4320" in host.calls[0]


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
    host = quiet_host(
        "".join(f"{n} old none - - - - - - 827200 1000000\n" for n in folders),
        world.host_root,
        " ".join(folders),
    )
    for name, outs in folders.items():
        listing = ""
        for o, subs in outs.items():
            listing += f"dir {runs}/{name}/out/{o}\n"
            listing += "".join(f"sub {runs}/{name}/out/{o}/{s}\n" for s in subs)
        host.reply(f"cd {runs}/{name} || exit 3", 0, listing)
    # no folder holds a PULLED marker: only the local record can prove it
    host.reply("MANIFEST.sha256", 0, "e3b0  ./r.txt\n").reply("/PULLED 2>/dev/null", 1, "")
    clean_old(world.repo(), "7d", remote=host, keep_unproven=True)
    assert removed_of(host) == ["full", "pages"]


def test_outputs_declaration() -> None:
    assert spec.outputs_declaration({"outputs_dir": "/h/out"}) == "dir /h/out\n"
    assert spec.outputs_declaration({"outputs_dir": ""}).startswith("elsewhere:")
    assert spec.outputs_declaration({}).startswith("elsewhere:")
    assert spec.outputs_declaration(
        {"outputs_dir": "/q", "outputs_elsewhere": "shared\nqueue"}
    ) == ("elsewhere: shared queue\n")


def test_the_age_rule_deletes_unproven_and_unfinished_with_reasons(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = (
        row("gone", **LISTED)
        + row("stale", state="unfinished", code="-", warned=NOW - 2 * DAY)
        + "live active -\n"
        + row("new")
    )
    host = quiet_host(listing, world.host_root, "gone stale live new")
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["gone", "stale"]
    out = capsys.readouterr().out
    assert "no pull proof (age rule)" in out and "unfinished and untouched" in out
    assert not any("OUTPUTS" in c for c in host.calls)  # the rule needs no proof lookup


def test_keep_unproven_keeps_the_proof_rule(world) -> None:  # type: ignore[no-untyped-def]
    host = quiet_host("stale unfinished none\n")
    clean_old(world.repo(), "7d", remote=host, keep_unproven=True)
    assert not any(c.startswith("rm -rf") for c in host.calls)


def test_a_run_something_links_into_is_kept(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = row("gone", **LISTED) + row("free", **LISTED)
    host = quiet_host(listing, world.host_root, "gone free")
    link = f"/elsewhere/documents-release\t{world.host_root}/runs/gone/out\n"
    host.reply("-type l -exec", 0, link)
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["free"]
    out = capsys.readouterr().out
    assert "a product lives here" in out and "/elsewhere/documents-release" in out


def test_a_relative_link_keeps_a_run_too(world, capsys) -> None:  # type: ignore[no-untyped-def]
    listing = row("gone", **LISTED) + row("free", **LISTED)
    host = quiet_host(listing, world.host_root, "gone free")
    link = f"{world.host_root}/assets/vectors\t../runs/gone/out\n"
    host.reply("-type l -exec", 0, link)
    clean_old(world.repo(), "7d", remote=host)
    assert removed_of(host) == ["free"]
    assert "a product lives here" in capsys.readouterr().out


def test_broken_links_are_a_warning_after_a_pass(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = quiet_host(row("gone", **LISTED), world.host_root, "gone").reply(
        "-xtype l", 0, "/h/stage/dead\n"
    )
    assert clean_old(world.repo(), "7d", remote=host) == 0
    assert "WARNING: 1 broken link(s)" in capsys.readouterr().out
    assert "git-v0" in [c for c in host.calls if "-xtype l" in c][0]  # uv git checkouts skipped


def test_the_after_job_pass_uses_the_host_retention_and_never_fails(world, capsys) -> None:  # type: ignore[no-untyped-def]
    assert world.repo().host(None).retention == "7d"
    host = quiet_host(row("gone", **LISTED), world.host_root, "gone")
    clean_after_job(world.repo(), None, host)
    assert any(c.startswith("rm -rf") for c in host.calls)
    silent = FakeRemote()
    clean_after_job(world.repo(), None, silent)  # a second job in the hour does not wait on it
    assert not silent.calls
    assert "less than an hour ago" in capsys.readouterr().out
    (stamp,) = world.repo().state.glob("after-job-*.stamp")
    os.utime(stamp, (0, 0))
    clean_after_job(world.repo(), None, silent)  # nothing answers: said, not raised
    assert "retention pass after the job skipped" in capsys.readouterr().out
