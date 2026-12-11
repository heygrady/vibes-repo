"""Design goal: an upload never drops a path silently, big files travel as sha256-checked parts
that rejoin byte for byte, and a rerun of the same files is skipped."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pytest
from vibes_scheduler.ssh import Session
from vibes_scheduler.transfer import _upload_tar, chunk_ranges, expand_paths, send_chunk

from .conftest import FakeRemote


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


def test_small_files_stream_by_local_tar_into_a_remote_tar(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    seen: dict[str, object] = {}

    def answer(argv, **kw):  # type: ignore[no-untyped-def]
        if argv[0] == "tar":
            seen["list"] = Path(argv[-1]).read_text()  # the file list, before it is removed
            seen["env"] = kw["env"].get("COPYFILE_DISABLE")
        return 0

    fake = runner(answer)
    sess = Session(tmp_path / "state", "j", FakeRemote())
    _upload_tar(sess, tmp_path, ["a.py", "b/c.py"], "/h/job code")
    local, remote = fake.calls
    assert local[:6] == ["tar", "--no-xattrs", "-C", str(tmp_path), "-czf", "-"]
    assert seen == {"list": "a.py\nb/c.py\n", "env": "1"}
    assert remote == ["ssh", "fake", "mkdir -p '/h/job code' && tar -C '/h/job code' -xzf -"]


def test_a_failed_remote_tar_stops_the_upload(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    runner(lambda argv, **kw: 0 if argv[0] == "tar" else 2)
    with pytest.raises(SystemExit):
        _upload_tar(Session(tmp_path / "state", "j", FakeRemote()), tmp_path, ["a"], "/h/x")


def test_a_part_is_sent_by_cat_and_checked_by_its_digest(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    path = tmp_path / "big.bin"
    path.write_bytes(b"0123456789")
    want = hashlib.sha256(b"2345").hexdigest()
    host = FakeRemote().reply("sha256sum", 0, "")  # the part is not there yet

    def answer(argv, **kw):  # type: ignore[no-untyped-def]
        host.reply("sha256sum", 0, f"{want}  /h/p/00001.part\n")  # then it arrives whole
        return 0

    fake = runner(answer)
    send_chunk(Session(tmp_path / "state", "j", host), path, 2, 4, "/h/p/00001.part")
    assert fake.calls == [["ssh", "fake", "cat > /h/p/00001.part"]] and bytes(fake.sent) == b"2345"
    assert sum("sha256sum /h/p/00001.part" in c for c in host.calls) == 2  # before and after
