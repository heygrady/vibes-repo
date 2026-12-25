"""Design goal: `storage --gdrive --fix` deletes only what a record clearly calls expired scratch
(3 days past its lease, nothing kept, only-there or unexpired inside, no doubled name), to Drive's
trash, after reading the record again, with a dated line each and a cap on one pass."""

from __future__ import annotations

import datetime as dt
import json
import subprocess
from pathlib import Path
from types import SimpleNamespace

import pytest
from vibes_scheduler import drive_check, drive_fix, processes

TODAY = dt.date(2026, 12, 25)
OLD, FRESH = "2026-12-22", "2026-12-23"  # 3 and 2 days past


def scratch(until: str | None = OLD, **more: object) -> str:
    lease = {"lease": {"until": until}} if until else {}
    return json.dumps({"designation": "scratch", **lease, **more})


def scan(records: dict[str, str], *files: str, size: int = 10) -> drive_check.Scan:
    paths = [f"{folder}/asset.json" for folder in records] + list(files)
    entries = [{"Path": p, "Size": size} for p in paths]
    return drive_check.Scan("g:repo", entries, records, [])


def chosen(found: drive_check.Scan) -> tuple[list[str], dict[str, str]]:
    go, kept = drive_fix.candidates(found, TODAY)
    return [g.path for g in go], dict(kept)


def test_only_scratch_three_days_past_its_lease_goes() -> None:
    records = {
        "work/old": scratch(),
        "work/old/sub": scratch("2026-12-01"),
        "work/fresh": scratch(FRESH),
        "work/kept": json.dumps({"designation": "keep", "lease": {"until": OLD}}),
        "work/cache": json.dumps({"designation": "cache", "lease": {"until": OLD}}),
        "work/open": scratch(None),
    }
    go, kept = chosen(scan(records, "work/old/w.bin"))
    assert go == ["work/old"] and not kept  # nested goes with its parent


@pytest.mark.parametrize(
    "inner",
    [
        json.dumps({"designation": "keep"}),
        scratch(record="this"),
        scratch(FRESH),
        scratch(None),
        scratch(record="external:other"),
        "not json",
    ],
)
def test_something_inside_keeps_the_folder(inner: str) -> None:
    go, kept = chosen(scan({"work/a": scratch(), "work/a/in": inner}))
    assert go == [] and "work/a/in" in kept["work/a"]


def test_expired_scratch_that_is_part_of_something_kept_stays() -> None:
    records = {
        "models/m/v34/full-gbm": scratch(),
        "jobs/kept": json.dumps({"designation": "keep"}),
        "jobs/kept/outputs/1": scratch(),
        "jobs/a/outputs/1": scratch(),
    }
    go, kept = chosen(scan(records))
    assert go == ["jobs/a/outputs/1"]
    assert "outside" in kept["models/m/v34/full-gbm"]
    assert "part of jobs/kept" in kept["jobs/kept/outputs/1"]


def test_what_is_never_deleted() -> None:
    records = {
        "": scratch(),
        "work": scratch(),
        "projects/x/y": scratch(),
        "work/mine": scratch(record="this"),
        "work/twin": scratch(),
        "work/half": scratch(),
        "work/unread": scratch(),
    }
    found = scan(records, "work/half/_filing")
    found.entries.append({"Path": "work/twin/asset.json", "Size": 1})
    found.entries.append({"Path": "work/unread/x/asset.json", "Size": 1})
    go, kept = chosen(found)
    assert go == []
    assert set(kept) == set(records) - {""}


class Drive:
    def __init__(self, records: dict[str, str], fail: str = "") -> None:
        self.records, self.fail, self.calls = records, fail, []  # type: ignore[var-annotated]

    def run(self, argv: list[str], **_kw: object) -> subprocess.CompletedProcess[str]:
        self.calls.append(argv[1:])
        if argv[1] == "cat":
            folder = argv[2].removeprefix("g:repo/").removesuffix("/asset.json")
            return subprocess.CompletedProcess(argv, 0, self.records[folder], "")
        failed = bool(self.fail) and argv[-1].endswith(self.fail)
        return subprocess.CompletedProcess(argv, int(failed), "", "quota")


def use(monkeypatch: pytest.MonkeyPatch, drive: Drive) -> list[str]:
    monkeypatch.setattr(processes, "runner", SimpleNamespace(run=drive.run))
    return [c[-1] for c in drive.calls]


def purged(drive: Drive) -> list[str]:
    return [c[-1] for c in drive.calls if c[0] == "purge"]


def test_deletes_go_to_the_trash_and_are_logged(world, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    records = {"work/a": scratch(), "work/b": scratch(), "work/c": scratch()}
    now = {**records, "work/b": scratch("2027-01-30")}  # renewed since the listing
    drive = Drive(now, fail="work/c")
    use(monkeypatch, drive)
    repo = world.repo()
    assert drive_fix.fix(repo, scan(records), dry_run=True, today=TODAY) == 0
    assert drive.calls == []
    assert drive_fix.fix(repo, scan(records), today=TODAY) == 1  # one purge failed
    assert purged(drive) == ["g:repo/work/a", "g:repo/work/c"]
    assert all("--drive-use-trash=true" in c for c in drive.calls if c[0] == "purge")
    said = capsys.readouterr().out
    assert "skipped work/b: its record changed" in said and "failed work/c" in said
    (log,) = repo.state.glob("cleanup-*.txt")
    (line,) = log.read_text().splitlines()
    assert "g:repo/work/a" in line and "lease ended 2026-12-22" in line


@pytest.mark.parametrize(("folders", "size"), [(51, 1), (2, 101 * 2**30)])
def test_a_big_pass_needs_force(world, monkeypatch, capsys, folders: int, size: int) -> None:  # type: ignore[no-untyped-def]
    records = {f"work/{i}": scratch() for i in range(folders)}
    drive = Drive(records)
    use(monkeypatch, drive)
    found = scan(records, *[f"work/{i}/w" for i in range(folders)], size=size)
    assert drive_fix.fix(world.repo(), found, today=TODAY) == 1
    assert drive.calls == [] and "nothing deleted" in capsys.readouterr().out
    assert drive_fix.fix(world.repo(), found, force=True, today=TODAY) == 0
    assert len(purged(drive)) == folders


def test_storage_runs_it_for_the_repo_folder_only(world, runner, tmp_path: Path, capsys) -> None:  # type: ignore[no-untyped-def]
    from vibes_scheduler import storage

    from .conftest import drive_answer

    tree = tmp_path / "drive"
    (tree / "work/a").mkdir(parents=True)
    (tree / "work/a/asset.json").write_text(scratch("2000-01-01"))
    spec = "gdrive,root_folder_id=root:projects/fixture"
    fake = runner(drive_answer(tree, spec))
    storage.storage(world.repo(), gdrive="", fix=True, dry_run=True)
    assert "would delete work/a" in capsys.readouterr().out
    storage.storage(world.repo(), gdrive=spec, fix=True)
    assert "leave SPEC out" in capsys.readouterr().out
    assert not any(c[1] == "purge" for c in fake.calls)
