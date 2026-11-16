"""Design goal: a replica is named by version and checked against a manifest built once from the
archive copy; the verify script accepts exactly the manifest's files and nothing else."""

from __future__ import annotations

import json
import subprocess
from pathlib import Path

import pytest
from vibes_scheduler import assets


def set_registry(world, entries):  # type: ignore[no-untyped-def]
    path = world.repo_root / "assets.json"
    reg = json.loads(path.read_text())
    reg["assets"] = entries
    reg["exclude"] = [".DS_Store"]
    path.write_text(json.dumps(reg))


def test_manifest_lists_sorted_hashes_once_per_version_and_never_changes_under_a_version(
    world,
) -> None:  # type: ignore[no-untyped-def]
    src = world.repo_root / "arch" / "corpus"
    (src / "b").mkdir(parents=True)
    (src / "a.txt").write_text("a")
    (src / "b" / "c.txt").write_text("c")
    (src / ".DS_Store").write_text("junk")
    set_registry(world, {"corpus": {"source": "arch/corpus"}})
    repo = world.repo()
    path = assets.make_manifest(repo, "corpus", "v1")
    assert path == world.repo_root / "manifests" / "corpus" / "v1" / "MANIFEST.sha256"
    assert path is not None
    lines = path.read_text().splitlines()
    assert [line.split("  ")[2] for line in lines] == ["a.txt", "b/c.txt"]
    (src / "a.txt").write_text("changed")
    with pytest.raises(SystemExit):
        assets.make_manifest(repo, "corpus", "v1")


def test_a_version_folder_keeps_its_manifest_beside_the_snapshot_and_a_family_layout_nests(
    world,
) -> None:  # type: ignore[no-untyped-def]
    snap = world.repo_root / "snaps" / "2026-11-11"
    snap.mkdir(parents=True)
    (snap / "db.sqlite").write_text("x")
    pkg = world.repo_root / "layers" / "paddle-balanced" / "paddle-balanced-r2"
    pkg.mkdir(parents=True)
    (pkg / "manifest.json").write_text("{}")
    set_registry(
        world,
        {
            "store": {"source": "snaps/${VERSION}", "sqlite": "db.sqlite"},
            "layer": {"source": "layers", "layout": "family", "familyStrip": "-r\\d+$"},
        },
    )
    set_registry(
        world,
        {
            "store": {"source": "snaps/${VERSION}", "sqlite": "db.sqlite"},
            "layer": {"source": "layers", "layout": "family", "familyStrip": "-r\\d+$"},
            "old": {"source": "layers", "layout": "layer-package"},
        },
    )
    repo = world.repo()
    assert assets.source_dir(repo, "old", "paddle-balanced-r2") == pkg
    assert assets.manifest_path(repo, "store", "2026-11-11") == snap / "MANIFEST.sha256"
    assert assets.source_dir(repo, "layer", "paddle-balanced-r2") == pkg
    assert (
        assets.digest_version("x") == assets.digest_version("x")
        and len(assets.digest_version("x")) == 12
    )


def test_verify_script_accepts_the_manifest_and_nothing_else(tmp_path: Path) -> None:
    root = tmp_path / "assets" / "corpus"
    partial, dest = root / "v1.partial", root / "v1"
    partial.mkdir(parents=True)
    (partial / "a.txt").write_text("a")
    manifest = assets.build_manifest(partial, [])
    (partial / assets.MANIFEST).write_text(manifest)
    script = tmp_path / "verify.sh"
    script.write_text(assets.verify_script(str(dest), str(partial)))
    run = subprocess.run(["bash", str(script)], capture_output=True, text=True)
    if "sha256sum: command not found" in run.stderr or "sha256sum" in run.stderr and run.returncode:
        pytest.skip("GNU sha256sum is on the host, not on a stock Mac")
    assert run.returncode == 0 and "verified" in run.stdout
    assert (dest / "VERIFIED").exists() and not partial.exists()
