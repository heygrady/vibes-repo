"""Design goal: a packed part is one archive and its index on Drive, is what the cache's own
reader reads, opens again as the same files for a job that reads it, and is never left beside a
second pack or loose files. An index that names a path outside its folder is refused."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

import pytest
from vibes_scheduler import drive_host, drive_pack
from vibes_store import cache

from .test_drive_job import dest, make

NAMES = {"a.json": "one", "sub/b.json": "two", "sub/c.json": "three"}


@pytest.fixture
def plain_tar(monkeypatch: pytest.MonkeyPatch) -> None:
    """A fast test starts no process: the archive is a plain tar made here."""

    def tar(*args: str) -> None:
        if "-cf" in args:
            archive, folder = args[args.index("-cf") + 1], Path(args[args.index("-C") + 1])
            with tarfile.open(archive, "w") as tf:
                for name in Path(args[args.index("-T") + 1]).read_text().splitlines():
                    tf.add(folder / name, arcname=name)
        else:
            with tarfile.open(args[args.index("-xf") + 1]) as tf:
                tf.extractall(args[args.index("-C") + 1], filter="data")

    monkeypatch.setattr(drive_pack, "_tar", tar)
    monkeypatch.setattr(drive_pack, "_python_zstd", lambda: False)
    monkeypatch.setattr(drive_pack, "MIN_FILES", 3)


def part(job: drive_host.Job, files: dict[str, str] = NAMES) -> None:
    folder = job.out / "p"
    for rel, text in {**files, "DONE": "0"}.items():
        (folder / rel).parent.mkdir(parents=True, exist_ok=True)
        (folder / rel).write_text(text)


def filed(tmp: Path) -> list[str]:
    return sorted(p.relative_to(dest(tmp) / "p").as_posix() for p in (dest(tmp) / "p").rglob("*"))


def fake_rclone(root: Path):  # type: ignore[no-untyped-def]
    """The five verbs the cache's `fetch` uses, over the folder `root` as `fake:repo`."""

    def where(spec: str) -> Path:
        return root / spec.removeprefix("fake:repo").lstrip("/") if "fake:" in spec else Path(spec)

    def row(p: Path, name: str) -> dict[str, object]:
        if p.is_dir():
            return {"Path": name, "Size": -1, "IsDir": True}
        md5 = {"md5": drive_pack.md5(p)}
        return {"Path": name, "Size": p.stat().st_size, "IsDir": False, "Hashes": md5}

    def run(argv: list[str], **kw: object) -> subprocess.CompletedProcess[bytes]:
        verb, out = argv[1], b""
        paths = [a for a in argv[2:] if "/" in a or ":" in a]
        if verb == "lsjson":
            at = where(paths[-1])
            if not at.exists():
                return subprocess.CompletedProcess(argv, 3, b"", b"")
            files = (p for p in at.rglob("*") if p.is_file())
            rows = (
                row(at, at.name)
                if "--stat" in argv
                else [row(p, p.relative_to(at).as_posix()) for p in files]
            )
            out = json.dumps(rows).encode()
        elif verb == "cat":
            out = where(paths[-1]).read_bytes()
        elif verb == "copy":  # `--files-from-raw <names> <from> <to>`
            names = Path(argv[argv.index("--files-from-raw") + 1]).read_text().splitlines()
            for name in names:
                (Path(paths[-1]) / name).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(where(paths[-2]) / name, Path(paths[-1]) / name)
        else:
            assert verb == "copyto", argv
            Path(paths[-1]).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(where(paths[-2]), paths[-1])
        return subprocess.CompletedProcess(argv, 0, out, b"")

    return run


def test_a_packed_part_is_read_by_the_cache_and_opened_by_the_next_job(tmp_path, plain_tar) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path, DRIVE_PACK="1")
    drive_host.begin(job)
    part(job)
    assert drive_host.end(job, 0) == 0
    (archive,) = [n for n in filed(tmp_path) if n.endswith(".tar.zst")]
    assert filed(tmp_path) == sorted(["DONE", drive_pack.INDEX, archive])

    repo = tmp_path / "repo"
    (repo / ".local/archive").mkdir(parents=True)
    (repo / ".archive").symlink_to(".local/archive")
    (repo / "storage").mkdir()
    spec = {"drive": "fake:repo", "dir": ".local/archive", "keep_free_gib": 0, "budget_gib": 1}
    (repo / "storage/homes.json").write_text(json.dumps({"cache": spec}))
    reader = cache.Cache(
        repo,
        run=fake_rclone(tmp_path / "drive"),
        opened=lambda: "",
        say=lambda _: None,
        tar=drive_pack._tar,
    )
    here = cache.fetch(reader, ".archive/scores/parts/r1") / "p"
    assert {r: (here / r).read_text() for r in [*NAMES, "DONE"]} == {**NAMES, "DONE": "0"}

    receipt = json.loads((dest(tmp_path) / "RECEIPT.json").read_text())
    assert receipt["parts"]["p"] == {"files": 4, "bytes": 12, "packed": True}

    reads = {"scores": {"from": "scores/parts/r1", "to": str(tmp_path / "in/scores")}}
    later = make(tmp_path, DRIVE_READS=json.dumps(reads), DRIVE_DEST="scores/parts/r2")
    later.fetch()
    got = tmp_path / "in/scores/p"
    assert {
        p.relative_to(got).as_posix(): p.read_text() for p in got.rglob("*") if p.is_file()
    } == {
        **NAMES,
        "DONE": "0",
    }


def test_a_retry_leaves_one_pack_and_no_loose_file(tmp_path, plain_tar) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path, DRIVE_PACK="1")
    drive_host.begin(job)
    old = dest(tmp_path) / "p"
    old.mkdir(parents=True)
    for name in ("_pack-000000000000.tar.zst", "_pack.json", "a.json"):
        (old / name).write_text("earlier")
    part(job)
    job.file_part("p")
    assert len(filed(tmp_path)) == 3 and "a.json" not in filed(tmp_path)

    loose = make(tmp_path)  # packing turned off again: the pack goes
    (old / "DONE").unlink()
    loose.file_part("p")
    assert filed(tmp_path) == sorted(["DONE", "sub", *NAMES])


def test_a_tar_without_zstd_files_loose_and_says_so(
    tmp_path, plain_tar, monkeypatch, capsys
) -> None:  # type: ignore[no-untyped-def]
    def refuse(*args: str) -> None:
        raise drive_pack.BadPack("tar --zstd failed: unknown option")

    monkeypatch.setattr(drive_pack, "_tar", refuse)
    job = make(tmp_path, DRIVE_PACK="1")
    drive_host.begin(job)
    part(job)
    assert drive_host.end(job, 0) == 0
    assert filed(tmp_path) == sorted(["DONE", "sub", *NAMES])
    assert "not packed, filing 3 loose files" in capsys.readouterr().out


def test_an_unpacked_part_of_many_files_says_what_it_will_cost(
    tmp_path, monkeypatch, capsys
) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(drive_pack, "WARN_FILES", 2)
    job = make(tmp_path)
    drive_host.begin(job)
    part(job)
    job.file_part("p")
    said = capsys.readouterr().out
    assert "3 files, about 1 min" in said and '"pack": true' in said
    assert drive_pack.warning("p", 2) is None


@pytest.mark.parametrize("bad", ["../out", "/abs", "a/../../b"])
def test_an_index_that_leaves_its_folder_is_refused(bad: str) -> None:
    body = {"pack": "_pack-x.tar.zst", "files": {bad: [1, "m"]}}
    with pytest.raises(drive_pack.BadPack, match="outside its folder"):
        drive_pack.read_index(json.dumps(body).encode())
    assert drive_pack.read_index(b'{"a job": "file of that name"}') is None


@pytest.mark.skipif(sys.version_info < (3, 14), reason="python has its own zstd from 3.14")
def test_python_packs_where_there_is_no_zstd_program(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(drive_pack.shutil, "which", lambda _: None)
    folder, work = tmp_path / "part", tmp_path / "work"
    (folder / "sub").mkdir(parents=True)
    work.mkdir()
    files = {f"sub/{i}.json": folder / f"sub/{i}.json" for i in range(3)}
    for rel, path in files.items():
        path.write_text(rel)
    archive, index = drive_pack.pack(folder, files, work)
    found = drive_pack.read_index(index.read_bytes())
    assert found is not None and archive.read_bytes()[:4] == bytes.fromhex("28b52ffd")
    drive_pack.unpack(archive, tmp_path / "back", found[1])
    assert (tmp_path / "back/sub/2.json").read_text() == "sub/2.json"
