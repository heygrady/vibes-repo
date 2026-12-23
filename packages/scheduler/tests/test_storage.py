"""Design goal: the storage doctor sees every folder of a repo's share on a host or a Drive folder
the way the Mac doctor sees `.local/`: a folder with no record (and no parent record) is
undesignated, a cache over its budget, a scratch past its lease and a bad record are red, a `keep`
with neither `budget_gib` nor `versions` is a warning and one grown past twice its `size_gib` is
red, each with its size; the host walk and the rclone walk agree; `--fix` deletes only expired
scratch and a cache's oldest units, never `keep`; the after-job report never fails the job."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from vibes_scheduler import storage
from vibes_scheduler.storage_host import classify, local_rows, prune_plan, tree_stats

from .conftest import FakeRemote

TODAY = "2026-12-18"


def put(root: Path, rel: str, size: int = 0, record: dict[str, Any] | None = None) -> Path:
    folder = root / rel
    folder.mkdir(parents=True, exist_ok=True)
    if size:
        (folder / "data.bin").write_bytes(b"x" * size)
    if record is not None:
        (folder / "asset.json").write_text(json.dumps(record))
    return folder


def share(root: Path) -> Path:
    """A repo's share on a host: the cases the ticket names, and the ones that must stay quiet."""
    put(root, "", record={"designation": "keep", "record": "external:repo"})  # ignored
    put(root, "orphan", 4096)
    put(root, "shared/hf", 8192, {"designation": "cache", "rebuild": "hub", "budget_gib": 1e-9})
    put(root, "shared/pile", 4096, {"designation": "keep", "owner": "x"})
    put(root, "shared/grown", 8192, {"designation": "keep", "size_gib": 1e-9, "versions": "2"})
    put(root, "shared/bounded", 4096, {"designation": "keep", "budget": "1 GiB"})
    put(root, "shared/old", 4096, {"designation": "scratch", "lease": {"until": "2026-12-01"}})
    put(root, "shared/bad").joinpath("asset.json").write_text("{")
    put(root, "shared/theirs/x", 4096, {"designation": "keep", "record": "external:other"})
    put(root, "shared/theirs/x/deep", 0, {"designation": "scratch"})  # not walked: theirs
    put(root, "runs/r1", 4096)
    put(root, "runs/r2", 4096, {"designation": "scratch", "lease": {"until": "2026-12-02"}})
    (root / "cleanup-2026-12-18.txt").write_text("log\n")
    (root / "shared" / "stray.out").write_text("x")
    return root


def rules(found: list[storage.Finding]) -> dict[str, set[str]]:
    out: dict[str, set[str]] = {}
    for f in found:
        out.setdefault(f.rule, set()).add(f.path)
    return out


def test_the_host_walk_finds_each_case_with_its_size(tmp_path: Path) -> None:
    rows = local_rows(share(tmp_path / "host"))
    kinds = {r["path"]: r["kind"] for r in rows}
    assert kinds["runs"] == "scheduler" and kinds["runs/r2"] == "asset" and "runs/r1" not in kinds
    assert "shared" not in kinds and "shared/theirs/x/deep" not in kinds
    assert not any(p.startswith("cleanup-") for p in kinds)
    assert all(r["bytes"] > 0 for r in rows if r["path"] in ("orphan", "shared/hf"))
    found = storage.findings(rows, TODAY, lambda _t: False)
    got = rules(found)
    assert got["storage-undesignated"] == {"orphan", "shared/stray.out"}
    assert got["storage-over-budget"] == {"shared/hf"}
    assert got["storage-keep-unbounded"] == {"shared/pile"}
    assert got["storage-keep-grown"] == {"shared/grown"}
    assert got["storage-lease-expired"] == {"shared/old", "runs/r2"}
    assert got["storage-bad-record"] == {"shared/bad"}
    warn = [f for f in found if f.rule == "storage-keep-unbounded"][0]
    assert warn.severity == "warning" and "GiB" in warn.message
    assert (
        "scratch is deletable by policy" in [f for f in found if f.path == "shared/old"][0].message
    )


def test_the_rclone_walk_agrees_with_a_mount(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    mount = share(tmp_path / "drive")
    listing = [
        {"Path": str(p.relative_to(mount)), "Size": p.stat().st_size}
        for p in mount.rglob("*")
        if p.is_file()
    ]

    def answer(argv: list[str], **_kw: object) -> tuple[int, str]:
        if argv[:2] == ["rclone", "lsjson"]:
            assert argv[2:] == ["-R", "--files-only", "gdrive:projects/fixture"]
            return 0, json.dumps(listing)
        assert argv[:2] == ["rclone", "cat"]
        return 0, (mount / argv[2].removeprefix("gdrive:projects/fixture/")).read_text()

    runner(answer)
    remote = rules(storage.findings(storage.rclone_rows("gdrive:projects/fixture"), TODAY, bool))
    mounted = rules(storage.findings(local_rows(mount), TODAY, bool))
    assert remote == mounted


def test_a_closed_ticket_ends_a_lease() -> None:
    rows = [{"path": "w", "kind": "asset", "bytes": 1,
             "record": {"designation": "checkout", "lease": {"closes": "261201"}}}]  # fmt: skip
    assert rules(storage.findings(rows, TODAY, lambda t: t == "261201")) == {
        "storage-lease-expired": {"w"}
    }


def test_a_cache_loses_its_oldest_units_and_a_wrapper_is_opened(tmp_path: Path) -> None:
    cache = tmp_path / "hf"
    for i, name in enumerate(["models--a", "models--b", "models--c"]):
        unit = put(cache, f"hub/{name}", 4096 * 4)
        os.utime(unit / "data.bin", (1000 + i, 1000 + i))
    put(cache, "token", 0)
    total, unit = tree_stats(cache)[0], tree_stats(cache / "hub" / "models--a")[0]
    plan = prune_plan(cache, budget=total - unit * 1.5)
    assert [Path(u["path"]).name for u in plan] == ["models--a", "models--b"]
    assert prune_plan(cache, budget=10**12) == []


def test_a_shard_cache_over_budget_loses_segments_not_the_whole_cache(tmp_path: Path) -> None:
    for i, name in enumerate(("crops", "pages", "crops", "pages")):
        seg = tmp_path / "v1" / name / "segments" / f"s{i}"
        seg.mkdir(parents=True)
        (seg / "shard-00000.tar").write_bytes(b"x" * 100_000)
        os.utime(seg / "shard-00000.tar", (1000 + i, 1000 + i))
        os.utime(seg, (1000 + i, 1000 + i))
    plan = prune_plan(tmp_path, budget=tree_stats(tmp_path)[0] - 150_000)
    assert [Path(u["path"]).name for u in plan] == ["s0", "s1"]


def host_with(rows: list[dict[str, Any]], plan: list[dict[str, Any]] | None = None) -> FakeRemote:
    return (
        FakeRemote()
        .reply(" rows ", 0, json.dumps(rows))
        .reply(" plan-prune ", 0, json.dumps(plan or []))
        .reply("-type l -exec", 0, "")
        .reply("-xtype l", 0, "")
        .reply("rm -rf", 0, "")
    )


def test_the_report_names_sizes_and_fails_on_red(world, capsys) -> None:  # type: ignore[no-untyped-def]
    rows = local_rows(share(world.host_root))
    host = host_with(rows)
    assert storage.storage(world.repo(), remote=host) == 1
    out = capsys.readouterr().out
    assert out.startswith("storage on box (") and "RED storage-undesignated: orphan" in out
    assert "WARN storage-keep-unbounded: shared/pile" in out
    assert not any("rm -rf" in c for c in host.calls)  # a report deletes nothing
    assert storage.storage(world.repo(), remote=host, as_json=True) == 1
    assert json.loads(capsys.readouterr().out)["findings"]


def test_fix_deletes_expired_scratch_and_prunes_caches_never_keep(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root = world.host_root
    rows = local_rows(share(root))
    unit = str(root / "shared/hf/data.bin")
    host = host_with(rows, [{"path": unit, "bytes": 8192, "newest": 1.0}])
    storage.storage(world.repo(), fix=True, dry_run=True, remote=host)
    out = capsys.readouterr().out
    assert f"would remove {root}/shared/old" in out and f"would remove {root}/runs/r2" in out
    assert f"would remove {unit}" in out
    assert not any("rm -rf" in c for c in host.calls)
    storage.storage(world.repo(), fix=True, remote=host)
    deleted = " ".join(c for c in host.calls if "rm -rf" in c)
    assert f"{root}/shared/old" in deleted and unit in deleted and "cleanup-" in deleted
    assert "shared/pile" not in deleted and "shared/grown" not in deleted


def test_the_after_job_report_is_never_fatal(world, capsys) -> None:  # type: ignore[no-untyped-def]
    storage.report_after_job(world.repo(), None, FakeRemote().reply(" rows ", 1, "boom"))
    assert "storage report after the job skipped" in capsys.readouterr().out


def test_a_container_with_no_record_needs_one_on_each_child() -> None:
    records = {"shared/a": json.dumps({"designation": "cache", "rebuild": "x"})}
    tree = {"": [("shared", True)], "shared": [("a", True), ("b", True)]}
    rows = classify(records, lambda rel: tree.get(rel, []), lambda _rel: 1)
    assert {(r["path"], r["kind"]) for r in rows} == {
        ("shared/a", "asset"),
        ("shared/b", "undesignated"),
    }
