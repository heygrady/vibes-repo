"""docs/drive.md: one Drive volume, the same answers through a mount or through rclone; a mount
write never shows half a file; `parity` names what differs; `wait_for_mount` says it plainly.

The mount is a tmp folder; rclone is `stub_rclone`, a stand-in that answers rclone's argv over a
tmp folder (no process, no network)."""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from vibes_store import drive
from vibes_store.drive_sa import ServiceAccountReader, md5_of


def stub_rclone(root: Path) -> tuple[drive.Run, list[list[str]]]:
    """A `run` for RcloneVolume (the remote `fake:` is the folder `root`) and its argv record."""
    calls: list[list[str]] = []

    def where(spec: str) -> Path:
        assert spec.startswith("fake:"), spec
        return root / spec.removeprefix("fake:")

    def run(argv: list[str], **kw: Any) -> subprocess.CompletedProcess[bytes]:
        calls.append(argv)
        assert argv[0] == "rclone"
        verb, *args = argv[1:]
        flags = {a for a in args if a.startswith("-")}
        skip = {args[i + 1] for i, a in enumerate(args) if a in ("--include", "--hash-type")}
        named = kw["input"].decode().split("\n") if "--files-from-raw" in args else None
        args = [a for a in args if a not in ("--files-from-raw", "-")]
        pos = [a for a in args if not a.startswith("-") and a not in skip]
        out, code = b"", 0
        if verb == "lsjson":
            p = where(pos[0])
            if "--stat" in flags:
                if not p.exists():
                    return subprocess.CompletedProcess(argv, 3, b"", b"not found")
                out = json.dumps({"Path": p.name, "IsDir": p.is_dir()}).encode()
            else:
                walk = p.rglob("*") if "-R" in flags else p.iterdir()
                inc = args[args.index("--include") + 1] if "--include" in args else None
                rows = [
                    {
                        "Path": q.relative_to(p).as_posix(),
                        "Size": -1 if q.is_dir() else q.stat().st_size,
                        "IsDir": q.is_dir(),
                        "ID": f"id-{q.name}",
                        **(
                            {"Hashes": {"md5": md5_of(q)}}
                            if "--hash" in flags and not q.is_dir()
                            else {}
                        ),
                    }
                    for q in walk
                    if not ("--files-only" in flags and q.is_dir())
                    and (inc is None or drive._glob_match(inc, q.relative_to(p).as_posix()))
                ]
                out = json.dumps(rows).encode()
        elif verb == "cat":
            p = where(pos[0])
            if not p.is_file():
                return subprocess.CompletedProcess(argv, 3, b"", b"not found")
            out = p.read_bytes()
        elif verb == "rcat":
            where(pos[0]).parent.mkdir(parents=True, exist_ok=True)
            where(pos[0]).write_bytes(kw["input"])
        elif verb in ("copy", "copyto", "move", "moveto"):
            src, dst = (where(x) if x.startswith("fake:") else Path(x) for x in pos)
            if named is not None:
                for name in filter(None, named):
                    (dst / name).parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(src / name, dst / name)
            elif src.is_dir():
                shutil.copytree(src, dst, dirs_exist_ok=True)
            else:
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
            if verb.startswith("move"):  # the stub keeps the empty source folders away
                shutil.rmtree(src) if src.is_dir() else src.unlink()
        elif verb == "deletefile":
            where(pos[0]).unlink(missing_ok=True)
        else:
            code = 1
        return subprocess.CompletedProcess(argv, code, out, b"")

    return run, calls


@pytest.fixture(params=["mount", "rclone"])
def vol(request: pytest.FixtureRequest, tmp_path: Path) -> drive.DriveVolume:
    root = tmp_path / "drive"
    root.mkdir()
    if request.param == "mount":
        return drive.volume(mount=str(root), path="projects/r")
    (root / "projects/r").mkdir(parents=True)
    return drive.volume(remote="fake", path="projects/r", run=stub_rclone(root)[0])


def test_a_volume_reads_back_what_it_wrote(vol: drive.DriveVolume) -> None:
    assert not vol.exists("a/b.json")
    vol.write_json("a/b.json", {"x": 1})
    assert vol.exists("a/b.json") and vol.read_json("a/b.json") == {"x": 1}
    assert [e.path for e in vol.ls("a")] == ["b.json"]
    vol.delete("a/b.json")
    vol.delete("a/b.json")  # missing is fine
    assert not vol.exists("a/b.json")
    with pytest.raises(OSError):
        vol.read_bytes("a/b.json")


def test_files_and_folders_go_in_and_out(vol: drive.DriveVolume, tmp_path: Path) -> None:
    src = tmp_path / "src"
    (src / "sub").mkdir(parents=True)
    (src / "one.bin").write_bytes(b"1")
    (src / "sub" / "two.bin").write_bytes(b"22")
    vol.copy_in(src, "runs/r1")
    vol.copy_in(src / "one.bin", "solo.bin")
    listed = {e.path: e.size for e in vol.ls("runs/r1", recursive=True, files_only=True)}
    assert listed == {"one.bin": 1, "sub/two.bin": 2}
    assert vol.parity(src, "runs/r1").ok
    vol.copy_out("runs/r1", tmp_path / "back")
    vol.copy_out("solo.bin", tmp_path / "x" / "solo.bin")
    assert (tmp_path / "back" / "sub" / "two.bin").read_bytes() == b"22"
    assert (tmp_path / "x" / "solo.bin").read_bytes() == b"1"
    assert vol.child("runs").read_bytes("r1/one.bin") == b"1"
    vol.copy_out("runs/r1", tmp_path / "some", ["sub/two.bin"])
    assert [p.name for p in (tmp_path / "some").rglob("*") if p.is_file()] == ["two.bin"]


def test_ls_filters_by_glob_and_fills_md5(vol: drive.DriveVolume) -> None:
    vol.write_bytes("g/y/a/guide.pdf", b"pdf")
    vol.write_bytes("g/y/a/source.json", b"{}")
    vol.write_bytes("g/y/guide.pdf", b"shallow")
    vol.write_bytes("g/y/a/b/guide.pdf", b"deep")
    got = vol.ls("g", recursive=True, files_only=True, include="*/*/guide.pdf")
    assert [e.path for e in got] == ["y/a/guide.pdf"]
    assert got[0].md5 is None
    hashed = vol.ls("g", recursive=True, files_only=True, include="*/*/source.json", hashes=True)
    want = hashlib.md5(b"{}").hexdigest()  # noqa: S324
    assert [(e.path, e.md5) for e in hashed] == [("y/a/source.json", want)]
    assert hashed[0].id in (None, "id-source.json")  # a mount has no id
    names = {e.path for e in vol.ls("g", recursive=True, files_only=True, include="guide.pdf")}
    assert names == {"y/a/guide.pdf", "y/guide.pdf", "y/a/b/guide.pdf"}


def test_move_in_leaves_nothing_local(vol: drive.DriveVolume, tmp_path: Path) -> None:
    src = tmp_path / "src"
    (src / "sub").mkdir(parents=True)
    (src / "a.bin").write_bytes(b"1")
    (src / "sub" / "b.bin").write_bytes(b"22")
    vol.move_in(src, "m/dir")
    assert not src.exists() or not any(src.rglob("*"))
    assert vol.read_bytes("m/dir/sub/b.bin") == b"22"
    solo = tmp_path / "solo.bin"
    solo.write_bytes(b"s")
    vol.move_in(solo, "m/solo.bin")
    assert not solo.exists() and vol.read_bytes("m/solo.bin") == b"s"


def test_parity_names_what_differs(vol: drive.DriveVolume, tmp_path: Path) -> None:
    local = tmp_path / "local"
    local.mkdir()
    (local / "same").write_bytes(b"a")
    (local / "mine").write_bytes(b"a")
    (local / "grew").write_bytes(b"abc")
    vol.write_bytes("p/same", b"a")
    vol.write_bytes("p/theirs", b"a")
    vol.write_bytes("p/grew", b"a")
    got = vol.parity(local, "p")
    assert not got.ok
    assert (got.only_local, got.only_drive, got.size_differs) == (
        ["mine"],
        ["theirs"],
        [("grew", 3, 1)],
    )
    assert "size differs: grew (local 3, Drive 1)" in got.lines()


def test_a_mount_write_goes_through_a_temporary_and_a_rename(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vol = drive.MountVolume(tmp_path)
    seen: list[tuple[str, str]] = []
    real = drive.os.replace
    monkeypatch.setattr(
        drive.os, "replace", lambda a, b: (seen.append((Path(a).name, Path(b).name)), real(a, b))
    )
    vol.write_bytes("d/f.bin", b"x")
    assert seen == [(f".f.bin.tmp-{drive.os.getpid()}", "f.bin")]
    assert sorted(p.name for p in (tmp_path / "d").iterdir()) == ["f.bin"]


def test_rclone_uses_the_spec_it_was_given(tmp_path: Path) -> None:
    run, calls = stub_rclone(tmp_path)
    (tmp_path / "projects/r").mkdir(parents=True)
    drive.volume(remote="fake:", path="projects/r", run=run).ls(recursive=True, files_only=True)
    assert calls == [["rclone", "lsjson", "-R", "--files-only", "fake:projects/r"]]
    vol = drive.RcloneVolume("fake:projects/r", run=run)
    assert (
        vol.copy_in_command("/in", "x", dry_run=True)
        == "rclone copy --dry-run /in fake:projects/r/x"
    )
    assert (
        drive.RcloneVolume("gdrive,root_folder_id=root:").child("a").root
        == "gdrive,root_folder_id=root:a"
    )


def test_a_failed_rclone_says_so(tmp_path: Path) -> None:
    vol = drive.RcloneVolume("fake:none", run=stub_rclone(tmp_path)[0])
    with pytest.raises(drive.DriveError, match="rclone cat fake:none/x failed"):
        vol.read_bytes("x")


def test_settings_pick_the_mount_first_and_refuse_nothing() -> None:
    assert isinstance(drive.volume(mount="/m", remote="g", path="p"), drive.MountVolume)
    assert drive.volume(remote="g", path="projects/r").root == "g:projects/r"
    assert drive.from_spec("rclone:g:p").root == "g:p"
    assert drive.from_spec("/content/drive/MyDrive/x").root == "/content/drive/MyDrive/x"
    with pytest.raises(drive.DriveError):
        drive.volume()
    with pytest.raises(ValueError):
        drive.MountVolume("/m").read_bytes("../etc")


def test_waiting_for_a_mount_says_where_and_gives_up_loudly(tmp_path: Path) -> None:
    said: list[str] = []
    waits: list[float] = []
    assert not drive.wait_for_mount(tmp_path / "mnt", 12, say=said.append, sleep=waits.append)
    assert sum(waits) >= 12
    assert said[0].startswith(f"waiting for Drive mount at {tmp_path / 'mnt'}")
    assert said[-1] == f"Drive is not mounted at {tmp_path / 'mnt'} after 15s"
    assert drive.wait_for_mount(tmp_path, 0, say=said.append, sleep=waits.append)


def test_the_service_account_reader_is_read_only_and_checks_md5(tmp_path: Path) -> None:
    class Response:
        status_code = 200

        def __init__(self) -> None:
            import io

            self.raw = io.BytesIO(b"pdf bytes")

        def __enter__(self) -> Response:
            return self

        def __exit__(self, *_: object) -> None:
            return None

    class Session:
        def get(self, url: str, **_kw: object) -> Response:
            assert "files/ID?alt=media" in url
            return Response()

    reader = ServiceAccountReader(session=Session())
    assert not hasattr(reader, "upload") and not hasattr(reader, "write_bytes")
    reader.download("ID", tmp_path / "a.pdf")
    assert (tmp_path / "a.pdf").read_bytes() == b"pdf bytes"
    reader.download("ID", tmp_path / "c.pdf", md5=md5_of(tmp_path / "a.pdf"))
    with pytest.raises(OSError, match="md5 differs"):
        reader.download("ID", tmp_path / "b.pdf", md5="0" * 32)
    assert not (tmp_path / "b.pdf").exists()
    with pytest.raises(OSError, match="GOOGLE_APPLICATION_CREDENTIALS"):
        ServiceAccountReader(key=tmp_path / "missing.json").session()
