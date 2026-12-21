"""Design goal: a replica is named by version and checked against a manifest built once from the
archive copy; the verify script accepts exactly the manifest's files and nothing else."""

from __future__ import annotations

import json

import pytest
from vibes_scheduler import assets

from .conftest import FakeRemote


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


def test_push_rsyncs_the_snapshot_to_a_partial_and_verifies_it_by_a_slurm_job(
    world, runner
) -> None:  # type: ignore[no-untyped-def]
    src = world.repo_root / "arch" / "corpus"
    src.mkdir(parents=True)
    (src / "a.txt").write_text("a")
    set_registry(world, {"corpus": {"source": "arch/corpus"}})
    repo = world.repo()
    manifest = assets.make_manifest(repo, "corpus", "v1")
    assert manifest is not None
    home = str(world.host_root / "assets")
    partial = f"{home}/corpus/v1.partial"
    sent: dict[str, bytes] = {}

    def answer(argv, input=None, **kw):  # type: ignore[no-untyped-def]
        command = argv[-1]
        if input is not None:
            sent[command] = input
        return 0, b"verified\n" if "sbatch --wait" in command else b""

    fake = runner(answer)
    assets.push(repo, "corpus", "v1", remote=FakeRemote())
    rsync = next(c for c in fake.calls if c[0] == "rsync")
    assert rsync[-2:] == [f"{src}/", f"user@box:{partial}/"]
    assert "--exclude=.DS_Store" in rsync and "--exclude=MANIFEST.sha256" in rsync
    assert sent[f"cat > {partial}/MANIFEST.sha256"] == manifest.read_bytes()
    assert sent[f"cat > {partial}.verify.sh"].decode() == assets.verify_script(
        f"{home}/corpus/v1", partial
    )
    assert any("rm -f" in c[-1] and ".verify.sh" in c[-1] for c in fake.calls)  # cleaned up


def test_a_failed_remote_command_stops_the_push(runner) -> None:  # type: ignore[no-untyped-def]
    runner(lambda argv, **kw: 255)
    with pytest.raises(SystemExit):
        assets.ssh(FakeRemote(), "true")


def test_a_replica_is_marked_verified_only_after_every_check() -> None:
    text = assets.verify_script("/r/assets/c/v1", "/r/assets/c/v1.partial")
    order = ["set -euo pipefail", "sha256sum --quiet --strict -c -", "| diff -", "> VERIFIED",
             "chmod a-w", "mv /r/assets/c/v1.partial /r/assets/c/v1"]  # fmt: skip
    at = [text.index(x) for x in order]
    assert at == sorted(at)
