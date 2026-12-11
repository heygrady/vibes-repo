"""The plugin's choices: where the RAM root is, which runs it prunes, and what a run gets."""

import os
import sys
from pathlib import Path

import pytest

from vibes_test_ram_temp import mac_mount, prune_dead_runs, ram_root


def test_linux_uses_dev_shm_when_writable() -> None:
    assert ram_root("linux", exists=lambda p: True, writable=lambda p: True) == Path("/dev/shm")
    assert ram_root("linux", exists=lambda p: True, writable=lambda p: False) is None


def test_mac_creates_the_ram_disk_once_when_missing() -> None:
    mounted: set[Path] = set()

    def create() -> bool:
        mounted.add(mac_mount())
        return True

    root = ram_root(
        "darwin", exists=lambda p: p in mounted, writable=lambda p: True, create_mac=create
    )
    assert root == mac_mount()


def test_mac_without_a_ram_disk_changes_nothing() -> None:
    assert (
        ram_root(
            "darwin", exists=lambda p: False, writable=lambda p: True, create_mac=lambda: False
        )
        is None
    )


def test_other_platforms_change_nothing() -> None:
    assert ram_root("win32") is None


def test_prunes_only_runs_whose_process_is_gone(tmp_path: Path) -> None:
    for name in ["pytest-repo-11", "pytest-repo-22", "other-33"]:
        (tmp_path / name).mkdir()
    prune_dead_runs(tmp_path, alive=lambda pid: pid == 22)
    assert sorted(p.name for p in tmp_path.iterdir()) == ["other-33", "pytest-repo-22"]


def test_a_run_puts_tmp_path_and_tmpdir_under_the_root_and_removes_its_folder(
    pytester: pytest.Pytester, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = tmp_path / "ram"
    root.mkdir()
    monkeypatch.setenv("VIBES_TEST_RAM_ROOT", str(root))
    monkeypatch.delenv("VIBES_TEST_RAM", raising=False)
    pytester.makepyfile(
        f"""
        import os, tempfile
        def test_where(tmp_path):
            assert str(tmp_path).startswith({str(root)!r})
            assert os.environ["TMPDIR"].startswith({str(root)!r})
            assert tempfile.gettempdir().startswith({str(root)!r})
        """
    )
    # pytester's own runners pass --basetemp, which the plugin rightly defers to: run pytest bare.
    result = pytester.run(sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider")
    result.assert_outcomes(passed=1)
    assert list(root.iterdir()) == []  # the run's folder is gone


def test_off_switch_and_explicit_basetemp_win(
    pytester: pytest.Pytester, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = tmp_path / "ram"
    root.mkdir()
    monkeypatch.setenv("VIBES_TEST_RAM_ROOT", str(root))
    pytester.makepyfile(
        f"""
        def test_where(tmp_path):
            assert not str(tmp_path).startswith({str(root)!r})
        """
    )
    monkeypatch.setenv("VIBES_TEST_RAM", "0")
    pytester.run(sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider").assert_outcomes(
        passed=1
    )
    monkeypatch.delenv("VIBES_TEST_RAM")
    pytester.runpytest_subprocess(f"--basetemp={tmp_path / 'explicit'}").assert_outcomes(passed=1)
    assert os.listdir(root) == []
