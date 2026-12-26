"""docs/cache.md: fetch brings a path from the record, checked and whole; file never replaces and
marks what is unfinished; evict removes only what Drive has; `missing` names the command.

Drive is `FakeDrive`, a stand-in that answers rclone's argv over a tmp folder (no network).
`tar --zstd` is `fake_tar`."""

from __future__ import annotations

import hashlib
import io
import json
import shutil
import subprocess
import tarfile
import time
from pathlib import Path
from typing import Any

import pytest
from vibes_store import cache as vc
from vibes_store import cache_pack
from vibes_store.cache_base import within
from vibes_store.cache_fetch import missing
from vibes_store.homes import Homes, HomesError


def _md5(path: Path) -> str:
    return hashlib.md5(path.read_bytes()).hexdigest()


def _row(path: Path, name: str) -> dict[str, Any]:
    if path.is_dir():
        return {"Path": name, "Size": -1, "IsDir": True}
    size = path.stat().st_size
    return {"Path": name, "Size": size, "IsDir": False, "Hashes": {"md5": _md5(path)}}


class FakeDrive:
    """The remote `fake:repo` is the folder `root`."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.verbs: list[str] = []
        self.fail: str | None = None  # a verb that fails, as a cut connection would

    def where(self, spec: str) -> Path:
        if not spec.startswith("fake:"):
            return Path(spec)
        return self.root / spec.removeprefix("fake:repo").lstrip("/")

    def __call__(self, argv: list[str], **kw: Any) -> subprocess.CompletedProcess[bytes]:
        verb, args = argv[1], argv[2:]
        self.verbs.append(verb)
        valued = ("--hash-type", "--files-from-raw", "--drive-chunk-size")
        opts = {args[i]: args[i + 1] for i, a in enumerate(args) if a in valued}
        pos = [a for a in args if not a.startswith("-") and a not in opts.values()]

        def done(out: bytes = b"", code: int = 0) -> subprocess.CompletedProcess[bytes]:
            return subprocess.CompletedProcess(argv, code, out, b"cut")

        if verb == self.fail:
            return done(code=1)
        first = self.where(pos[0])
        if verb == "lsjson":
            if not first.exists():
                return done(code=3)
            if "--stat" in args:
                return done(json.dumps(_row(first, first.name)).encode())
            deep = "-R" in args
            found = first.rglob("*") if deep else first.iterdir()
            files = [p for p in found if p.is_file() or not deep]
            rows = [_row(p, p.relative_to(first).as_posix()) for p in files]
            return done(json.dumps(rows).encode())
        if verb == "cat":
            return done(first.read_bytes())
        if verb == "rcat":
            first.parent.mkdir(parents=True, exist_ok=True)
            first.write_bytes(kw["input"])
        elif verb == "mkdir":
            first.mkdir(parents=True, exist_ok=True)
        elif verb == "deletefile":
            first.unlink()
        else:
            second = self.where(pos[1])
            if verb == "copyto":
                pairs = [(first, second)]
            else:
                names = Path(opts["--files-from-raw"]).read_text().splitlines()
                pairs = [(first / n, second / n) for n in names]
            for a, b in pairs:
                if "--immutable" in args and b.exists() and _md5(a) != _md5(b):
                    return done(code=1)
                b.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(a, b)
        return done()


def fake_tar(*args: str, read: Any = None) -> None:
    """`-cf <archive> -C <folder> -T <names>` and `-xf <archive> -C <into> [<path>...]`,
    uncompressed."""
    if args[0] == "-xOf":
        with tarfile.open(args[1]) as tar:
            held = [out.read() for m in tar if (out := tar.extractfile(m))]
        read(io.BytesIO(b"".join(held)))
        return
    mode, archive, _, folder = args[:4]
    if mode == "-xf":
        with tarfile.open(archive) as tar:
            for path in args[4:]:
                assert any(within(m.name, path) for m in tar), f"{path}: not in the archive"
            some = [m for m in tar if not args[4:] or any(within(m.name, p) for p in args[4:])]
            tar.extractall(folder, members=some, filter="data")
        return
    with tarfile.open(archive, "w") as tar:
        for name in Path(args[5]).read_text().splitlines():
            tar.add(Path(folder) / name, arcname=name)


def write(root: Path, files: dict[str, str]) -> None:
    for rel, text in files.items():
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        (root / rel).write_text(text)


class Rig:
    def __init__(self, tmp: Path, budget_gib: float = 1.0) -> None:
        self.repo, self.drive = tmp / "repo", FakeDrive(tmp / "drive")
        self.drive.root.mkdir()
        spec = {"drive": "fake:repo", "dir": ".local/archive", "keep_free_gib": 0}
        body = {"cache": {**spec, "budget_gib": budget_gib}}
        write(self.repo, {"storage/homes.json": json.dumps(body)})
        (self.repo / ".local/archive").mkdir(parents=True)
        (self.repo / ".archive").symlink_to(".local/archive")
        self.clock = 1_000_000.0
        self.opened = "n/something/else\n"
        self.cache = vc.Cache(
            self.repo,
            run=self.drive,
            now=lambda: self.clock,
            opened=lambda: self.opened,
            say=lambda _: None,
            tar=fake_tar,
        )


@pytest.fixture
def rig(tmp_path: Path) -> Rig:
    return Rig(tmp_path.resolve())


def test_fetch_brings_a_folder_to_the_same_path_and_missing_names_the_command(rig: Rig) -> None:
    write(rig.drive.root, {"models/a/w.bin": "weights", "models/a/sub/c.json": "{}"})
    line = missing(rig.cache, ".archive/models/a")
    assert line and line.endswith("`uv run python -m vibes_store.cache fetch .archive/models/a`")
    got = vc.fetch(rig.cache, ".archive/models/a")
    assert got == rig.repo / ".archive/models/a"
    assert (got / "w.bin").read_text() == "weights"
    assert missing(rig.cache, got) is None
    # the parent folder is not whole, so a reader of it is told to fetch it
    assert missing(rig.cache, ".archive/models") is not None
    vc.fetch(rig.cache, ".archive/models")
    assert missing(rig.cache, ".archive/models") is None
    assert [i.key for i in vc.status(rig.cache).items] == ["models"]


def test_an_interrupted_fetch_leaves_nothing_that_looks_whole(rig: Rig) -> None:
    write(rig.drive.root, {"set/1": "one", "set/2": "two"})
    rig.drive.fail = "copy"
    with pytest.raises(OSError, match="rclone"):
        vc.fetch(rig.cache, ".archive/set")
    assert not (rig.repo / ".archive/set").exists()
    rig.drive.fail = None
    vc.fetch(rig.cache, ".archive/set")
    assert vc.status(rig.cache).items[0].bytes == 6


def test_fetch_never_overwrites_a_changed_file(rig: Rig) -> None:
    write(rig.drive.root, {"set/1": "one"})
    vc.fetch(rig.cache, ".archive/set")
    (rig.repo / ".archive/set/1").write_text("mine")
    with pytest.raises(vc.CacheError, match="differ from Drive"):
        vc.fetch(rig.cache, ".archive/set")
    assert (rig.repo / ".archive/set/1").read_text() == "mine"


def test_fetch_says_when_drive_has_nothing_or_cannot_be_asked(rig: Rig) -> None:
    with pytest.raises(vc.CacheError, match="never filed"):
        vc.fetch(rig.cache, ".archive/nope")
    rig.drive.fail = "lsjson"
    with pytest.raises(OSError, match="rclone"):
        vc.fetch(rig.cache, ".archive/nope")


def test_file_copies_once_checks_and_refuses_a_different_file(rig: Rig) -> None:
    run = rig.repo / ".local/work/run"
    asset = '{"designation": "scratch", "owner": "me"}'
    write(run, {"out/1": "one", "2": "two", "asset.json": asset})
    assert vc.file(rig.cache, run) == "fake:repo/.local/work/run"
    there = rig.drive.root / ".local/work/run"
    meta = json.loads((there / "asset.json").read_text())
    assert (meta["designation"], meta["owner"], meta["files"]) == ("keep", "me", 2)
    assert not (there / "_filing").exists()
    assert rig.drive.verbs.index("mkdir") < rig.drive.verbs.index("copy")
    vc.file(rig.cache, run)  # the same again is fine
    (run / "2").write_text("changed")
    with pytest.raises(vc.CacheError, match="use a new path"):
        vc.file(rig.cache, run)
    assert (there / "2").read_text() == "two"


def test_a_half_filed_folder_is_refused_until_filed_again(rig: Rig) -> None:
    write(rig.repo / ".archive/out", {"1": "one"})
    rig.drive.fail = "copy"
    with pytest.raises(OSError, match="rclone"):
        vc.file(rig.cache, ".archive/out")
    rig.drive.fail = None
    with pytest.raises(vc.CacheError, match="not finished"):
        vc.fetch(rig.cache, ".archive/out")
    vc.file(rig.cache, ".archive/out")
    assert not (rig.drive.root / "out/_filing").exists()


def test_many_small_files_are_packed_and_read_back_the_same(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(cache_pack, "PACK_FILES", 3)
    run = rig.repo / ".local/work/pages"
    files = {"1.txt": "a", "2.txt": "bb", "d/3 x.txt": "ccc"}
    write(run, files)
    vc.file(rig.cache, run)
    there = sorted(p.name for p in (rig.drive.root / ".local/work/pages").iterdir())
    assert there[0].startswith("_pack-") and there[1:] == ["_pack.json", "asset.json"]
    vc.file(rig.cache, run)
    shutil.rmtree(run)
    vc.fetch(rig.cache, ".local/work/pages/d")  # under .local/ the pack is the unit
    assert {p: (run / p).read_text() for p in files} == files
    meta = json.loads((run / "asset.json").read_text())
    assert meta["designation"] == "cache" and "fetch .local/work/pages" in meta["rebuild"]
    vc.fetch(rig.cache, ".local/work/pages")


def test_evict_trims_the_least_recently_used_and_only_what_drive_has(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=10 / 2**30)
    write(rig.drive.root, {"old/1": "x" * 8, "new/1": "y" * 8, "mine/1": "z" * 8})
    for name in ("mine", "old", "new"):
        rig.clock += 1
        vc.fetch(rig.cache, f".archive/{name}")
    (rig.repo / ".archive/mine/1").write_text("local work")
    rig.clock += 24 * 3600
    assert vc.evict(rig.cache, dry_run=True).removed
    assert (rig.repo / ".archive/old/1").exists()
    out = vc.evict(rig.cache)
    assert [i.key for i in out.removed] == ["old", "new"]
    assert [k for k, _ in out.kept] == ["mine"]
    assert not (rig.repo / ".archive/old").exists()
    assert (rig.repo / ".archive/mine/1").read_text() == "local work"


def test_evict_lists_drive_once_however_many_units_it_checks(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.drive.root, {f"set/{n}": "x" for n in range(30)} | {"twice/1": "y"})
    for n in range(30):
        vc.fetch(rig.cache, f".archive/set/{n}")
    vc.fetch(rig.cache, ".archive/twice")
    (rig.drive.root / "twice/1").write_text("another version")
    rig.clock += 24 * 3600
    rig.drive.verbs.clear()
    out = vc.evict(rig.cache)
    assert rig.drive.verbs == ["lsjson"]
    assert len(out.removed) == 30
    assert out.kept == [("twice", "1 file(s) differ from Drive or are not there")]


def test_evict_checks_a_file_against_the_pack_of_a_folder_above(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.repo / ".archive", {f"layer/parts/{n}": f"part {n}" for n in range(300)})
    vc.file(rig.cache, ".archive/layer")
    assert (rig.drive.root / "layer/_pack.json").exists()
    with rig.cache.state() as state:  # as `file --unfiled` records files it found there already
        files = state["entries"].pop("layer")["files"]
        for rel in ("parts/1", "parts/2"):
            entry = {"files": {"": files[rel]}, "packs": {}, "used": rig.clock}
            state["entries"][f"layer/{rel}"] = entry
    (rig.repo / ".archive/layer/parts/2").write_text("local work")
    rig.clock += 24 * 3600
    out = vc.evict(rig.cache)
    assert [i.key for i in out.removed] == ["layer/parts/1"]
    assert [k for k, _ in out.kept] == ["layer/parts/2"]
    assert not (rig.repo / ".archive/layer/parts/1").exists()
    assert (rig.repo / ".archive/layer/parts/2").read_text() == "local work"
    assert missing(rig.cache, ".archive/layer/parts/1") is not None


def test_evict_removes_nothing_when_drive_cannot_be_listed(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.drive.root, {"a/1": "x", "b/1": "y"})
    for name in ("a", "b"):
        vc.fetch(rig.cache, f".archive/{name}")
    rig.clock += 24 * 3600
    rig.drive.fail = "lsjson"
    rig.drive.verbs.clear()
    out = vc.evict(rig.cache)
    assert (out.removed, len(out.kept), rig.drive.verbs) == ([], 1, ["lsjson"])
    assert "cannot list Drive" in out.kept[0][1]
    assert (rig.repo / ".archive/a/1").exists()


def test_evict_keeps_what_was_just_used_or_is_open(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.drive.root, {"a/1": "x"})
    vc.fetch(rig.cache, ".archive/a")
    assert vc.evict(rig.cache).kept == [("a", "used in the last 12 hours")]
    rig.clock += 24 * 3600
    rig.opened = f"n{rig.cache.dir}/a/1\n"
    assert vc.evict(rig.cache).kept == [("a", "a file in it is open")]


def test_evict_keeps_what_is_held_until_the_day_is_over(tmp_path: Path) -> None:
    rig = Rig(tmp_path.resolve(), budget_gib=0)
    write(rig.drive.root, {"rounds/a/1": "x", "rounds/b/1": "y"})
    for name in ("a", "b"):
        vc.fetch(rig.cache, f".archive/rounds/{name}")
    day = time.strftime("%Y-%m-%d", time.localtime(rig.clock + 3 * 86400))
    vc.hold(rig.cache, ".archive/rounds/a", day)
    rig.clock += 2 * 86400
    out = vc.evict(rig.cache)
    assert out.kept == [("rounds/a", f"held until {day}")]
    assert [i.key for i in out.removed] == ["rounds/b"]
    rig.clock += 2 * 86400
    assert [i.key for i in vc.evict(rig.cache).removed] == ["rounds/a"]


def test_a_hold_is_for_a_filed_folder_and_ends(rig: Rig) -> None:
    write(rig.repo / ".archive", {"mine/1": "x"})
    today = time.strftime("%Y-%m-%d", time.localtime(rig.clock))
    with pytest.raises(vc.CacheError, match="`file` it first"):
        vc.hold(rig.cache, ".archive/mine", today)
    with pytest.raises(vc.CacheError, match="a day from today"):
        vc.hold(rig.cache, ".archive/mine", "2999-01-01")


def test_status_counts_files_that_are_only_here(rig: Rig) -> None:
    write(rig.repo / ".archive", {"fresh/1": "abc"})
    now = vc.status(rig.cache)
    assert (now.only_here, now.only_here_bytes, now.bytes) == (1, 3, 3)


def test_missing_is_silent_without_a_declared_cache(tmp_path: Path) -> None:
    write(tmp_path, {"storage/homes.json": "{}"})
    assert vc.missing(".archive/x", repo=tmp_path) is None


@pytest.mark.parametrize(
    "bad",
    [
        {"dir": "data"},
        {"drive": "gdrive:"},
        {"budget_gib": "1"},
        {"extra": 1},
        {"elsewhere": {"a": "../b"}},
    ],
)
def test_a_malformed_cache_declaration_is_refused(tmp_path: Path, bad: dict[str, Any]) -> None:
    spec = {"drive": "g:p", "dir": ".local/a", "budget_gib": 1, **bad}
    with pytest.raises(HomesError):
        Homes.parse(tmp_path, {"cache": spec})
