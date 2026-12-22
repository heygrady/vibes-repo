"""Design goal: a job's inputs are sized before a byte moves. What does not fit (this host's limit
on one job, the cache's budget, the free-space floor) is refused with nothing downloaded or
removed; what does fit pushes out the least recently used inputs, never one a live run reads."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
from vibes_scheduler import drive_host, drive_spec
from vibes_scheduler.budget_host import GIB, Limits, TooBig, make_room
from vibes_scheduler.repo import Host

from .test_drive_job import make, spec

NOW = 1_000_000_000.0
MIB = 2**20


def held(cache: Path, name: str, size: int, used: float, state: str | None = None) -> Path:
    """An input of `size` bytes in the cache, last used at `used`, read by a run in `state`."""
    entry = cache / name / "k"
    (entry / "files").mkdir(parents=True)
    (entry / "files/x").write_bytes(b"x" * size)
    (entry / "used").write_text("")
    if state:
        run = cache.parent / f"run-{name}/drive"
        run.mkdir(parents=True)
        (run / "status.json").write_text(json.dumps({"state": state}))
        (run / "link").symlink_to(entry / "files")
        (entry / "runs").write_text(f"{run}\t{run / 'link'}\n")
    os.utime(entry / "used", (used, used))
    return entry


def limits(floor: int = 0, budget: int | None = None, fetch: int | None = None) -> Limits:
    return Limits(floor, budget, fetch)


def test_an_input_over_the_hosts_limit_is_refused_until_its_size_is_named(tmp_path: Path) -> None:
    cache, want = tmp_path / "c", {tmp_path / "c/big/k": 200 * GIB}
    with pytest.raises(
        TooBig, match=r"200\.0 GiB to download.*limit of 50\.0 GiB.*fetch_gib\": 200"
    ):
        make_room(cache, want, limits(fetch=50 * GIB), free=900 * GIB)
    assert not (cache / "big").exists()
    coming, _ = make_room(cache, want, limits(fetch=50 * GIB), asked=200 * GIB, free=900 * GIB)
    assert coming == 200 * GIB
    with pytest.raises(TooBig, match="fetch_gib` of 199"):
        make_room(cache, {tmp_path / "c/b/k": 200 * GIB}, limits(), asked=199 * GIB, free=900 * GIB)


def test_what_is_already_held_costs_nothing(tmp_path: Path) -> None:
    entry = held(tmp_path / "c", "a", 5 * MIB, NOW)
    assert make_room(tmp_path / "c", {entry: 5 * MIB}, limits(fetch=1), free=0) == (0, [])


def test_the_least_recently_used_go_first_and_only_as_many_as_needed(tmp_path: Path) -> None:
    cache = tmp_path / "c"
    old, mid, new = (held(cache, n, 2 * MIB, NOW - d) for n, d in (("o", 9), ("m", 5), ("n", 1)))
    coming, dropped = make_room(
        cache, {cache / "w/k": 3 * MIB}, limits(budget=8 * MIB), free=GIB, now=NOW
    )
    assert coming == 3 * MIB and [e for e, _ in dropped] == [old]
    assert not old.exists() and mid.exists() and new.exists()


@pytest.mark.parametrize(
    ("state", "stays"),
    [("running", True), ("fetching", True), ("done", False), ("failed", False)],
)
def test_an_input_a_live_run_reads_never_goes(tmp_path: Path, state: str, stays: bool) -> None:
    cache = tmp_path / "c"
    entry = held(cache, "a", 4 * MIB, NOW - 99, state)
    want = {cache / "w/k": 4 * MIB}
    if stays:
        with pytest.raises(TooBig, match="over its budget"):
            make_room(cache, want, limits(budget=6 * MIB), free=GIB, now=NOW)
        assert entry.exists() and not (cache / "w").exists()
    else:
        make_room(cache, want, limits(budget=6 * MIB), free=GIB, now=NOW)
        assert not entry.exists()
        assert not (tmp_path / "run-a/drive/link").is_symlink()  # no link left hanging


def test_the_free_floor_holds_and_a_refusal_removes_nothing(tmp_path: Path) -> None:
    cache = tmp_path / "c"
    entry = held(cache, "a", 1 * MIB, NOW - 99)
    with pytest.raises(TooBig, match="must stay free"):
        make_room(cache, {cache / "w/k": 9 * MIB}, limits(floor=10 * MIB), free=12 * MIB, now=NOW)
    assert entry.exists()
    make_room(cache, {cache / "w/k": 3 * MIB}, limits(floor=10 * MIB), free=12 * MIB, now=NOW)
    assert not entry.exists()  # 12 - 3 + 1 = 10: just enough


def test_a_download_under_way_counts_in_full(tmp_path: Path) -> None:
    cache = tmp_path / "c"
    make_room(cache, {cache / "first/k": 8 * MIB}, limits(floor=2 * MIB), free=12 * MIB)
    with pytest.raises(TooBig, match="must stay free"):
        make_room(cache, {cache / "second/k": 8 * MIB}, limits(floor=2 * MIB), free=12 * MIB)


def test_a_job_refuses_before_its_first_download(tmp_path: Path) -> None:
    job = make(tmp_path, MAX_FETCH_GIB="0.000000001")
    with pytest.raises(drive_host.Refused, match="Nothing was downloaded"):
        job.fetch()
    assert not list((tmp_path / "cache").rglob("files"))
    make(tmp_path, MAX_FETCH_GIB="0.000000001", DRIVE_FETCH_GIB="1").fetch()


def test_each_kind_of_host_has_its_own_limits() -> None:
    def of(raw: dict[str, object]) -> dict[str, str]:
        return Host("h", "u@h", "/r", (), raw).disk_limits

    mac = {"DISK_FLOOR_GIB": "15", "CACHE_BUDGET_GIB": "10", "MAX_FETCH_GIB": "2"}
    assert of({"kind": "local"}) == mac
    assert of({"min_free_gib": 150})["DISK_FLOOR_GIB"] == "150"
    assert of({})["MAX_FETCH_GIB"] == "50"
    assert of({"kind": "colab"}) == {"DISK_FLOOR_GIB": "10"}  # its disk goes with it
    assert "MAX_FETCH_GIB" not in of({"kind": "local", "max_fetch_gib": 0})


def test_a_spec_names_its_size_as_a_number() -> None:
    host = Host("h", "u@h", "/r", (), {"rclone_remote": "gdrive"})
    assert drive_spec.problem(spec(fetch_gib=120), host) is None
    for bad in ("big", 0, True):
        assert "fetch_gib" in (drive_spec.problem(spec(fetch_gib=bad), host) or "")
