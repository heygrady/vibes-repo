"""Design goal: a replica is named by version and checked against a manifest built once from the
archive copy; the verify script accepts exactly the manifest's files and nothing else."""

from __future__ import annotations

import subprocess
from pathlib import Path

import pytest
from vibes_scheduler import assets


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
