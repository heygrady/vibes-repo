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
from vibes_scheduler.pull import (
    drops_weights,
    manifest_sha,
    pull_dir,
    pull_files,
    pull_pages,
    pull_top_files,
    sync_outputs,
    write_asset_record,
)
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
    assert fake.calls == [["ssh", "fake", "tar -C /h/out/part-1 --exclude=.nv -cf - ."]]
    if sent == b"result\n":
        assert (local / "r.txt").read_bytes() == sent and (local / ".verified").exists()
        assert any("PULLED" in c and manifest_sha(manifest) in c for c in host.calls)
    else:
        assert not local.exists() and not any("printf" in c for c in host.calls)


def test_a_gpu_compile_cache_is_in_neither_the_manifest_nor_the_stream(
    tmp_path: Path, runner
) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("", 0, "./src/p1\n")
    fake = runner(lambda argv, **k: 1)
    sess = Session(tmp_path / "state", "j", host)
    pull_dir(sess, "/h/out/serve", tmp_path / "home")
    pull_pages(sess, {"outputs_dir": "/h/out", "page_marker": "DONE"}, tmp_path / "home")
    manifest = next(c for c in host.calls if "MANIFEST.sha256" in c)
    folder, pages = (call[-1] for call in fake.calls)
    assert "'*/.nv/*'" in manifest and "'*/.nv/*'" in pages
    assert "--exclude=.nv" in folder and "--exclude=.nv" in pages


def test_top_level_files_travel_in_one_stream_and_a_digest_mismatch_stays_on_the_host(
    tmp_path: Path, runner
) -> None:  # type: ignore[no-untyped-def]
    good, bad = b"0\n", b'{"a": 1}\n'
    listing = f"{digest(good)}  ./DONE\n{digest(b'other')}  ./job.json\n"
    host = FakeRemote().reply("sha256sum", 0, listing)
    archive = tar_of({"DONE": good, "job.json": bad})
    fake = runner(lambda argv, stdout, **k: stdout.write(archive) and 0)
    sess = Session(tmp_path / "state", "j", host)
    assert pull_top_files(sess, {"outputs_dir": "/h/out"}, tmp_path / "home") == ["DONE"]
    assert len(fake.calls) == 1 and "tar -cf - -T" in fake.calls[0][-1]
    assert (tmp_path / "home" / "DONE").read_bytes() == good
    assert [p.name for p in (tmp_path / "home").iterdir()] == ["DONE"]


def test_each_page_pull_sends_its_own_list_so_two_pulls_on_one_host_never_share_it(
    tmp_path: Path, runner
) -> None:  # type: ignore[no-untyped-def]
    """Two pulls at once shared /tmp/vibes-scheduler-pull.list and pulled each other's pages."""
    host = FakeRemote().reply("", 0, "./src/p1\n")  # the host's finished pages
    lists: list[str] = []

    def answer(argv, stdout, **k):  # type: ignore[no-untyped-def]
        command = argv[-1]
        lst = command.split("cat ", 1)[1].split(" ", 1)[0]
        sha = command.split("> ", 1)[1].split(" ", 1)[0]
        lists.append(lst)
        assert f"rm -f {sha} {lst}" in command  # both removed on the host after the stream
        data = b"page\n"
        stdout.write(tar_of({"src/p1/DONE": data, sha: f"{digest(data)}  src/p1/DONE\n".encode()}))
        return 0

    runner(answer)
    job = {"outputs_dir": "/h/out", "page_marker": "DONE", "page_depth": 2}
    for n in (1, 2):
        sess = Session(tmp_path / "state", f"j{n}", host)
        assert pull_pages(sess, job, tmp_path / f"home{n}") == 1
        assert (tmp_path / f"home{n}" / "src/p1/DONE").read_text() == "page\n"
    assert len(set(lists)) == 2 and all(
        lst.startswith("/tmp/vibes-scheduler-pull.") for lst in lists
    )
    assert [c for c in host.calls if c.startswith("cat > ")] == [f"cat > {lst}" for lst in lists]


def _pull_one(tmp_path: Path, runner, local: Path, files: dict[str, bytes]) -> bool:  # type: ignore[no-untyped-def]
    manifest = "".join(f"{digest(d)}  ./{n}\n" for n, d in files.items())
    host = FakeRemote().reply("MANIFEST.sha256", 0, manifest).reply("printf", 0)
    archive = tar_of({**files, "MANIFEST.sha256": manifest.encode()})
    runner(lambda argv, stdout, **k: stdout.write(archive) and 0)
    return pull_dir(Session(tmp_path / "state", "j", host), "/h/out/src", local)


def test_a_pull_that_lacks_local_files_sets_the_old_folder_aside_instead_of_deleting_it(
    tmp_path: Path, runner
) -> None:  # type: ignore[no-untyped-def]
    """2026-12-17: a gap-fill pull replaced guide folders whole, deleting ~12,000 earlier pages."""
    local = tmp_path / "home" / "src"
    (local / "scan-0001").mkdir(parents=True)
    (local / "scan-0001" / "page.json").write_text("earlier run\n")
    (local / ".verified").write_text("1 files sha256-verified\n")
    assert _pull_one(tmp_path, runner, local, {"scan-0002/page.json": b"gap fill\n"})
    assert (local / "scan-0002" / "page.json").read_bytes() == b"gap fill\n"
    [aside] = [p for p in local.parent.iterdir() if p.name.startswith("src.before-pull-")]
    assert (aside / "scan-0001" / "page.json").read_text() == "earlier run\n"


def test_a_pull_that_holds_every_local_file_replaces_the_folder(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    local = tmp_path / "home" / "src"
    local.mkdir(parents=True)
    (local / "r.txt").write_text("old\n")
    (local / ".verified").write_text("1 files sha256-verified\n")
    assert _pull_one(tmp_path, runner, local, {"r.txt": b"new\n"})
    assert (local / "r.txt").read_bytes() == b"new\n"
    assert [p.name for p in local.parent.iterdir()] == ["src"]


@pytest.mark.parametrize(
    ("mode", "over", "wanted"),
    [
        ("smoke", {}, True),
        ("burnin", {}, True),
        ("full", {}, False),
        ("smoke", {"keep_trial_weights": True}, False),
        ("smoke", {"outputs_dir": "/h/shared/models"}, False),
        ("smoke", {"outputs_dir": "/h/runs/j-smoke/../other"}, False),
        ("smoke", {"outputs_dir": "/h/runs/j-smoke-2/out"}, False),
        ("smoke", {"outputs_dir": None}, False),
    ],
)
def test_only_a_trial_drops_weights_and_only_in_its_own_run_folder(mode, over, wanted) -> None:  # type: ignore[no-untyped-def]
    job = {"outputs_dir": "/h/runs/j-smoke/out", **over}
    assert drops_weights(job, mode, "/h/runs/j-smoke") is wanted


@pytest.mark.parametrize("trial", [True, False])
def test_a_trials_weights_go_on_the_host_before_the_folder_is_hashed(
    tmp_path: Path, runner, trial: bool
) -> None:  # type: ignore[no-untyped-def]
    manifest = f"{digest(b'result\n')}  ./r.txt\n"
    host = FakeRemote().reply("for d in */", 0, "part-1\n").reply("MANIFEST.sha256", 0, manifest)
    host.reply("printf", 0).reply("-delete", 0, "./part-1/final/model.safetensors\n")
    archive = tar_of({"r.txt": b"result\n", "MANIFEST.sha256": manifest.encode()})
    runner(lambda argv, stdout, **k: stdout.write(archive) and 0)
    sess = Session(tmp_path / "state", "j", host)
    job = {"outputs_dir": "/h/out", "drop_weights": trial}
    assert sync_outputs(sess, job, tmp_path / "home") == 0
    order = ["drop" if "-delete" in c else "hash" for c in host.calls if "find ." in c]
    assert order == (["drop", "hash"] if trial else ["hash"])
    if trial:
        drop = next(c for c in host.calls if "-delete" in c)
        assert drop.startswith("cd /h/out && ") and "/HOLD" in drop  # a held run keeps them
        assert "find ./part-1 -type f " in drop and "'*.safetensors'" in drop
    assert (tmp_path / "home" / "part-1" / "r.txt").read_bytes() == b"result\n"


def test_named_files_keep_their_folders_and_a_bad_digest_is_counted(tmp_path: Path, runner) -> None:  # type: ignore[no-untyped-def]
    good = b'{"f1": 0.7}\n'
    listing = f"{digest(good)}  ./model/metrics.json\n{digest(b'other')}  ./model/log.txt\n"
    host = FakeRemote().reply("sha256sum", 0, listing)
    archive = tar_of({"model/metrics.json": good, "model/log.txt": b"changed"})
    runner(lambda argv, stdout, **k: stdout.write(archive) and 0)
    sess = Session(tmp_path / "state", "j", host)
    got = pull_files(sess, "/h/out", "-path './model/*'", tmp_path / "home")
    assert got == (["model/metrics.json"], 1)
    assert (tmp_path / "home" / "model" / "metrics.json").read_bytes() == good
    assert not (tmp_path / "home" / "model" / "log.txt").exists()
    unreachable = Session(tmp_path / "state", "j", FakeRemote().reply("sha256sum", 255, ""))
    assert pull_files(unreachable, "/h/out", "-path './model/*'", tmp_path / "home") == ([], 1)
