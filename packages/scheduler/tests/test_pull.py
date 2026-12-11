"""Design goal: every output file is checked against the sha256 the host computed before it is
placed; finished pages and folders are pulled once; a pull record tags only the policy folder."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

from vibes_scheduler.pull import (
    write_asset_record,
)
from vibes_scheduler.repo import PullRecord


def test_the_asset_record_tags_only_the_policy_folder_and_never_overwrites(tmp_path: Path) -> None:
    rec = PullRecord(".local/work/gpu-host")
    root = tmp_path / ".local" / "work" / "gpu-host" / "job-a"
    job = {"name": "job-a", "track": "documents"}
    assert write_asset_record(rec, tmp_path, "myrepo", root, job, date(2026, 11, 9)) is True
    body = json.loads((root / "asset.json").read_text())
    assert body["designation"] == "scratch" and body["owner"] == "myrepo, documents track"
    assert body["lease"]["until"] == "2026-11-16"
    assert write_asset_record(rec, tmp_path, "myrepo", root, job, date(2026, 12, 1)) is False
    other = tmp_path / ".local" / "scratch" / "gpu-host" / "x"
    assert write_asset_record(rec, tmp_path, "myrepo", other, {"name": "x"}) is False
    assert not other.exists()
