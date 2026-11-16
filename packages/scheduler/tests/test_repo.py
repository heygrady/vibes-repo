"""Design goal: a repo is its scheduler.json, found upward from the cwd; no path lives in the
package. A host is `ssh` as written, or `user` plus the machine its environments file names."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from vibes_scheduler import Repo


def write(root: Path, conf: dict, hosts: dict) -> None:
    root.mkdir(parents=True, exist_ok=True)
    (root / "scheduler.json").write_text(json.dumps(conf))
    (root / "hosts.json").write_text(json.dumps(hosts))


def test_find_walks_up_and_load_reads_the_blocks(tmp_path: Path) -> None:
    write(
        tmp_path,
        {
            "hosts": "hosts.json",
            "yield": {"prefix": "bg-", "shared": "shared/bg"},
            "pullRecord": {"workRoot": ".local/work/x", "leaseDays": 3},
            "requirePlan": True,
        },
        {"default": "a", "hosts": {"a": {"ssh": "u@a", "root": "/r", "path": ["/p"]}}},
    )
    deep = tmp_path / "x" / "y"
    deep.mkdir(parents=True)
    repo = Repo.find(deep)
    assert repo.root == tmp_path.resolve() and repo.label == tmp_path.name
    assert repo.require_plan and repo.pull_record and repo.pull_record.lease_days == 3
    assert repo.yield_signal and repo.yield_signal.signal == "YIELD"
    host = repo.host()
    assert (host.name, host.ssh, host.root, host.path) == ("a", "u@a", "/r", ("/p",))


def test_a_host_named_by_its_environments_file(tmp_path: Path) -> None:
    write(
        tmp_path,
        {"hosts": "hosts.json", "environments": "vibes.json"},
        {
            "default": "w",
            "hosts": {"w": {"user": "me", "environment": "worker:w", "root": "/r", "path": []}},
        },
    )
    (tmp_path / "vibes.json").write_text(json.dumps({"environments": {"worker:w": {"host": "m1"}}}))
    assert Repo.load(tmp_path).host().ssh == "me@m1"


def test_unknown_host_and_missing_config_exit_with_a_message(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write(
        tmp_path,
        {"hosts": "hosts.json"},
        {"default": "a", "hosts": {"a": {"ssh": "u@a", "root": "/r", "path": []}}},
    )
    with pytest.raises(SystemExit):
        Repo.load(tmp_path).host("zz")
    assert "unknown host 'zz'" in capsys.readouterr().err
    with pytest.raises(SystemExit):
        Repo.load(tmp_path / "nowhere")


def test_an_absolute_download_is_a_warning_unless_the_repo_refuses_it(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    write(tmp_path, {"hosts": "hosts.json"}, {"default": "a", "hosts": {}})
    repo = Repo.load(tmp_path)
    assert repo.download_root({"download_to": "out/x"}) == tmp_path / "out/x"
    assert repo.download_root({"download_to": "/abs/x"}) == Path("/abs/x")
    assert "machine path" in capsys.readouterr().out
    write(
        tmp_path, {"hosts": "hosts.json", "relativeDownloads": True}, {"default": "a", "hosts": {}}
    )
    with pytest.raises(SystemExit):
        Repo.load(tmp_path).download_root({"download_to": "~/x"})
