"""Design goal: every output file is checked against the sha256 the host computed before it is
placed; finished pages and folders are pulled once; a pull record tags only the policy folder."""

from __future__ import annotations

import hashlib
import io
import json
import tarfile
from datetime import date
from pathlib import Path

import pytest
from vibes_scheduler.pull import manifest_sha, pull_dir, pull_top_files, write_asset_record
from vibes_scheduler.repo import PullRecord
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote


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


def tar_of(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w") as tf:
        for name, data in files.items():
            info = tarfile.TarInfo(f"./{name}")
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@pytest.mark.parametrize("sent", [b"result\n", b"corrupted\n"])
def test_pull_dir_streams_the_folder_by_tar_and_keeps_it_only_when_every_digest_matches(
    tmp_path: Path, runner, sent: bytes
) -> None:  # type: ignore[no-untyped-def]
    manifest = f"{digest(b'result\n')}  ./r.txt\n"
    host = FakeRemote().reply("MANIFEST.sha256", 0, manifest).reply("printf", 0)
    archive = tar_of({"r.txt": sent, "MANIFEST.sha256": manifest.encode()})
    fake = runner(lambda argv, stdout, **k: stdout.write(archive) and 0)
    sess = Session(tmp_path / "state", "j", host)
    local = tmp_path / "home" / "part-1"
    assert pull_dir(sess, "/h/out/part-1", local) is (sent == b"result\n")
    assert fake.calls == [["ssh", "fake", "tar -C /h/out/part-1 -cf - ."]]
    if sent == b"result\n":
        assert (local / "r.txt").read_bytes() == sent and (local / ".verified").exists()
        assert any("PULLED" in c and manifest_sha(manifest) in c for c in host.calls)
    else:
        assert not local.exists() and not any("printf" in c for c in host.calls)


def test_top_level_files_are_read_by_cat_and_a_digest_mismatch_stays_on_the_host(
    tmp_path: Path, runner
) -> None:  # type: ignore[no-untyped-def]
    good, bad = b"0\n", b'{"a": 1}\n'
    listing = f"{digest(good)}  ./DONE\n{digest(b'other')}  ./job.json\n"
    host = FakeRemote().reply("sha256sum", 0, listing)
    fake = runner(lambda argv, **k: (0, good if argv[-1].endswith("/DONE") else bad))
    sess = Session(tmp_path / "state", "j", host)
    assert pull_top_files(sess, {"outputs_dir": "/h/out"}, tmp_path / "home") == ["DONE"]
    assert fake.calls == [
        ["ssh", "fake", "cat /h/out/DONE"],
        ["ssh", "fake", "cat /h/out/job.json"],
    ]
    assert (tmp_path / "home" / "DONE").read_bytes() == good
    assert not (tmp_path / "home" / "job.json").exists()
