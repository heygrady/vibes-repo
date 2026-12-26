"""Design goal: a job's first step starts as soon as its own inputs are there. An input brings only
the files it names, the same ones whether its folder is packed or loose; one marked `later` arrives
while the job works, and a step that asks for one that failed is told why."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest
from vibes_scheduler import drive_host, drive_pack

from .test_drive_job import make

pytestmark = pytest.mark.usefixtures("plain_tar")


def reading(tmp: Path, **reads: dict[str, object]) -> drive_host.Job:
    """A job over `drive/big` (a loose folder) and `drive/packed` (the same files as one pack)."""
    files = {"core/a.bin": b"a", "core/b.bin": b"b", "extra/c.bin": b"c"}
    for rel, data in files.items():
        for home in ("drive/big", "loose"):
            (tmp / home / rel).parent.mkdir(parents=True, exist_ok=True)
            (tmp / home / rel).write_bytes(data)
    if not (tmp / "drive/packed").exists():
        (tmp / "drive/packed").mkdir()
        (tmp / "work").mkdir()
        packed = drive_pack.pack(tmp / "loose", {r: tmp / "loose" / r for r in files}, tmp / "work")
        for p in packed:
            shutil.move(p, tmp / "drive/packed" / p.name)
    wanted = {n: {**r, "to": str(tmp / "run/in/drive" / n)} for n, r in reads.items()}
    return make(tmp, DRIVE_READS=json.dumps(wanted))


def names(folder: Path) -> list[str]:
    return sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file())


@pytest.mark.parametrize("home", ["big", "packed"])
def test_an_input_brings_only_the_files_it_names_packed_or_not(tmp_path, home) -> None:  # type: ignore[no-untyped-def]
    job = reading(tmp_path, m={"from": home, "only": ["core/**"]})
    assert drive_host.begin(job) == 0
    assert names(Path(job.reads["m"]["to"]).resolve()) == ["core/a.bin", "core/b.bin"]
    none = reading(tmp_path, m={"from": home, "only": ["nope/**"]})
    with pytest.raises(drive_host.Refused, match="no file at .* matches"):
        none.fetch()


def test_a_later_input_does_not_hold_up_the_first_step(tmp_path, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(drive_host.signal, "signal", lambda *_: None)
    job = reading(tmp_path, now={"from": "big"}, vectors={"from": "packed", "later": True},
                  gone={"from": "packed", "later": True})  # fmt: skip
    assert drive_host.begin(job) == 0
    first, late = Path(job.reads["now"]["to"]), Path(job.reads["vectors"]["to"])
    assert first.is_dir() and not late.exists()
    assert "the job's own work starts now" in capsys.readouterr().out
    job.reads["gone"]["from"] = "deleted-since"
    assert drive_host.later(job) == 0
    assert names(late.resolve()) == names(first.resolve())
    assert "nothing at deleted-since" in job.late("gone").read_text()  # told to `drive_in`


def test_many_small_loose_files_are_named_before_they_are_copied() -> None:
    assert "2430 loose files averaging 40 KB" in str(drive_pack.loose_note("m", [40_000] * 2430))
    assert drive_pack.loose_note("m", [40_000] * 100) is None
    assert drive_pack.loose_note("m", [50 * 2**20] * 600) is None
