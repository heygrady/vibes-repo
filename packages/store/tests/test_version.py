"""docs/version.md: a version is written whole or not at all, never rewritten, copied verified."""

import json
from pathlib import Path

import pytest
from vibes_store import Code, Damaged, check_version, copy_version, manifest, testing, write_version
from vibes_store.version import partial_of


def test_versions_conform(tmp_path: Path) -> None:
    testing.versions(tmp_path)


def code() -> Code:
    return Code("t", "c")


def test_a_failed_fill_leaves_nothing_published(tmp_path: Path) -> None:
    def fill(folder: Path) -> None:
        (folder / "a.bin").write_bytes(b"a")
        raise RuntimeError("the builder died")

    with pytest.raises(RuntimeError):
        write_version(tmp_path / "v1", fill, dataset="d", version="v1", schema_version="1",
                      code=code())  # fmt: skip
    assert not (tmp_path / "v1").exists()
    built, _ = write_version(
        tmp_path / "v1",
        lambda f: (f / "b.bin").write_bytes(b"b"),
        dataset="d",
        version="v1",
        schema_version="1",
        code=code(),
    )
    assert [f.path for f in built.files] == ["b.bin"]  # the stale partial was cleared
    assert not partial_of(tmp_path / "v1").exists()


def test_asset_json_is_not_data_and_a_checkout_writes_its_own(tmp_path: Path) -> None:
    built, sha = write_version(tmp_path / "v1", lambda f: (f / "a.bin").write_bytes(b"a"),
                               dataset="d", version="v1", schema_version="1", code=code(),
                               asset={"designation": "keep", "record": "this"})  # fmt: skip
    assert [f.path for f in built.files] == ["a.bin"]
    copy_version(tmp_path / "v1", tmp_path / "checkout", asset={"designation": "checkout"})
    asset = json.loads((tmp_path / "checkout" / "asset.json").read_text())
    assert asset == {"designation": "checkout"}
    assert check_version(tmp_path / "checkout", sha) == built


def test_a_manifest_that_differs_from_the_catalog_is_damage(tmp_path: Path) -> None:
    write_version(tmp_path / "v1", lambda f: (f / "a.bin").write_bytes(b"a"), dataset="d",
                  version="v1", schema_version="1", code=code())  # fmt: skip
    with pytest.raises(Damaged, match="catalog"):
        check_version(tmp_path / "v1", "0" * 64)


def test_code_from_git(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    answers: dict[str, tuple[int, str]] = {}
    calls: list[tuple[list[str], Path]] = []

    class FakeGit:
        def run(self, args: list[str], cwd: Path) -> tuple[int, str]:
            calls.append((args, cwd))
            return answers.get(args[0], (128, ""))

    monkeypatch.setattr(manifest, "git_reader", FakeGit())
    assert Code.from_git("p", tmp_path).commit == "unknown"  # not a repo: git fails
    assert not Code.from_git("p", tmp_path).dirty
    answers.update({"rev-parse": (0, "abc123\n"), "status": (0, "?? f\n")})
    code = Code.from_git("p", tmp_path)
    assert (code.commit, code.dirty) == ("abc123", True)
    status = ["status", "--porcelain", "--", "."]
    assert calls[-2:] == [(["rev-parse", "HEAD"], tmp_path), (status, tmp_path)]
    answers["status"] = (0, "")
    assert not Code.from_git("p", tmp_path).dirty  # a clean tree


def test_file_extra_annotates_each_file(tmp_path: Path) -> None:
    built, _ = write_version(
        tmp_path / "v1",
        lambda f: (f / "a.bin").write_bytes(b"a"),
        dataset="d",
        version="v1",
        schema_version="1",
        code=code(),
        file_extra=lambda f: {"table": f.path.split(".")[0]},
    )
    assert built.files[0].extra == {"table": "a"}
