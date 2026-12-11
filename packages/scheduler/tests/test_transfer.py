"""Design goal: an upload never drops a path silently, big files travel as sha256-checked parts
that rejoin byte for byte, and a rerun of the same files is skipped."""

from __future__ import annotations

from pathlib import Path

import pytest
from vibes_scheduler.transfer import chunk_ranges, expand_paths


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
