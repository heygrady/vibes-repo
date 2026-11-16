"""Design goal: an upload never drops a path silently, big files travel as sha256-checked parts
that rejoin byte for byte, and a rerun of the same files is skipped."""

from __future__ import annotations

from pathlib import Path

import pytest
from vibes_scheduler.ssh import LocalShell, Session
from vibes_scheduler.transfer import chunk_ranges, expand_paths, upload


def test_expand_paths_refuses_empty_root_missing_and_unset_variable(tmp_path: Path) -> None:
    (tmp_path / "a").mkdir()
    (tmp_path / "a" / "x.py").write_text("1")
    (tmp_path / "a" / "x.pyc").write_text("1")
    assert expand_paths(tmp_path, ["a"], ["*.pyc"]) == ["a/x.py"]
    for bad in ("", ".", "nope", "${RUN}/x"):
        with pytest.raises(ValueError):
            expand_paths(tmp_path, [bad], [])
    assert expand_paths(tmp_path, ["a", "nope"], [], optional=["nope"]) == ["a/x.py", "a/x.pyc"]


def test_chunk_ranges_cover_the_file_and_an_empty_file_is_one_part() -> None:
    assert chunk_ranges(10, 4) == [(0, 4), (4, 4), (8, 2)]
    assert chunk_ranges(0, 4) == [(0, 0)]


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
