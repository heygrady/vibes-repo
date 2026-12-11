"""Design goal: an upload never drops a path silently, big files travel as sha256-checked parts
that rejoin byte for byte, and a rerun of the same files is skipped."""

from __future__ import annotations

from pathlib import Path

import pytest
from vibes_scheduler.ssh import LocalShell, Session
from vibes_scheduler.transfer import upload


def test_upload_sends_small_files_by_tar_big_ones_as_parts_and_skips_a_rerun(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    repo, dest = tmp_path / "repo", tmp_path / "host" / "dest"
    (repo / "data").mkdir(parents=True)
    (repo / "data" / "small.txt").write_text("small")
    big = bytes(range(256)) * 20_000  # 5 MB
    (repo / "data" / "big.bin").write_bytes(big)
    sess = Session(tmp_path / "state", "j", LocalShell())
    spec = {
        "paths": ["data"],
        "dest": str(dest),
        "chunk_mb": 1,
        "streams": 2,
        "verify": ["data/big.bin"],
    }
    upload(sess, repo, str(tmp_path / "host" / "run"), spec)
    assert (dest / "data" / "small.txt").read_text() == "small"
    assert (dest / "data" / "big.bin").read_bytes() == big
    assert "5 parts over 2 streams" in capsys.readouterr().out
    upload(sess, repo, str(tmp_path / "host" / "run"), spec)
    assert "already on the host" in capsys.readouterr().out
