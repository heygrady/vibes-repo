"""docs/homes.md: one homes.json per repo; `home()` resolves a product for this machine and raises
when there is no declared reading (no fallbacks); `check()` names what is wrong with the file.
Repos are tmp folders."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_store import homes
from vibes_store.homes import HomesError, Ref

DECL = {
    "volumes": {
        "archive": {"mac": ".archive"},
        "gdrive": {"rclone": "gdrive:", "colab": "/content/drive/MyDrive/projects/r"},
        "home": {"mac": "~/data"},
    },
    "products": {
        "guides": {
            "record": "gdrive:guides",
            "mirrors": ["archive:guides"],
            "read": {"mac": "archive:guides", "colab": "gdrive:guides"},
        },
        "bios": {"record": "archive:bios", "read": {"mac": "archive:bios"}},
    },
}


def repo(tmp_path: Path, decl: object = DECL) -> Path:
    (tmp_path / "storage").mkdir()
    (tmp_path / "storage" / "homes.json").write_text(json.dumps(decl))
    return tmp_path


def test_home_per_machine(tmp_path: Path) -> None:
    r = repo(tmp_path)
    assert homes.home("guides", repo=r, machine="mac") == r / ".archive" / "guides"
    assert homes.home("guides", repo=r, machine="colab") == Path(
        "/content/drive/MyDrive/projects/r/guides"
    )


def test_home_expands_tilde(tmp_path: Path) -> None:
    decl = json.loads(json.dumps(DECL))
    decl["products"]["x"] = {"record": "home:x", "read": {"mac": "home:x"}}
    h = homes.Homes.load(repo(tmp_path, decl))
    assert h.home("x", "mac") == Path("~/data/x").expanduser()


def test_no_reading_raises(tmp_path: Path) -> None:
    r = repo(tmp_path)
    with pytest.raises(HomesError, match="'bios' has no reading on machine 'colab'"):
        homes.home("bios", repo=r, machine="colab")
    with pytest.raises(HomesError, match="no product 'nope'"):
        homes.home("nope", repo=r, machine="mac")


def test_record_and_mirrors(tmp_path: Path) -> None:
    r = repo(tmp_path)
    assert homes.record("guides", repo=r) == Ref("gdrive", "guides")
    assert str(homes.record("guides", repo=r)) == "gdrive:guides"
    assert homes.mirrors("guides", repo=r) == (Ref("archive", "guides"),)
    assert homes.mirrors("bios", repo=r) == ()


def test_find_repo_walks_up(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    r = repo(tmp_path)
    (r / "a" / "b").mkdir(parents=True)
    monkeypatch.chdir(r / "a" / "b")
    assert homes.home("bios", machine="mac") == r / ".archive" / "bios"


def test_missing_file_raises(tmp_path: Path) -> None:
    with pytest.raises(HomesError, match="does not exist"):
        homes.load(tmp_path)


def test_check_clean(tmp_path: Path) -> None:
    assert homes.check(repo(tmp_path)) == []


def test_check_names_problems(tmp_path: Path) -> None:
    decl = {
        "volumes": {"archive": {"mac": ".archive"}},
        "products": {
            "a": {"record": "nas:a", "read": {"mac": "archive:a"}},
            "b": {"record": "archive:b", "mirrors": ["archive:b"], "read": {"colab": "archive:b"}},
        },
    }
    problems = homes.check(repo(tmp_path, decl))
    assert "product a: record nas:a names unknown volume 'nas'" in problems
    assert "product a: read.mac archive:a is neither the record nor a mirror" in problems
    assert "product b: read.colab is on 'archive', not on 'colab'" in problems
    assert "product b: the record archive:b is also listed as a mirror" in problems


@pytest.mark.parametrize(
    "decl",
    [
        [],
        {"volumes": {}, "extra": 1},
        {"products": {"a": {"read": {}}}},
        {"products": {"a": {"record": "nocolon"}}},
        {"products": {"a": {"record": "archive:../up"}}},
        {"volumes": {"v": {"mac": 3}}},
    ],
)
def test_check_reports_malformed(tmp_path: Path, decl: object) -> None:
    assert len(homes.check(repo(tmp_path, decl))) == 1


def test_detect_machine(tmp_path: Path) -> None:
    assert homes.detect_machine({"VIBES_MACHINE": "5090"}, "linux") == "5090"
    content = tmp_path / "content"
    content.mkdir()
    assert homes.detect_machine({"COLAB_RELEASE_TAG": "x"}, "linux", content) == "colab"
    assert homes.detect_machine({}, "darwin", tmp_path / "none") == "mac"
    with pytest.raises(HomesError, match="set VIBES_MACHINE"):
        homes.detect_machine({}, "linux", content)


def test_main(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("VIBES_MACHINE", "mac")
    r = repo(tmp_path)
    assert homes.main(["check", str(r)]) == 0
    assert homes.main(["home", "nope", str(r)]) == 1
    assert "no product" in capsys.readouterr().err
    assert homes.main(["home", "bios", str(r)]) == 0
    assert capsys.readouterr().out.strip() == str(r / ".archive" / "bios")
