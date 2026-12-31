"""Design goal: host-owned env defaults, free-space floor enforcement, idle uv cache clean,
versioned asset pruning (current + previous), and untagged/budget warnings in status."""

from __future__ import annotations

import json
import subprocess
from typing import Any

import pytest
from vibes_scheduler import assets, host, processes, status
from vibes_scheduler.repo import Host
from vibes_scheduler.retention import clean_uv_cache

from .conftest import FakeRemote


def test_host_env_defaults_and_overrides() -> None:
    slurm = Host(
        "5090",
        "me@5090",
        "/home/me/gpu-jobs",
        ("/usr/bin",),
        {"hf_home": "/home/me/gpu-jobs/shared/hf", "uv_cache_dir": "/home/me/gpu-jobs/shared/uv"},
    )
    assert slurm.host_env == {
        "UV_LINK_MODE": "hardlink",
        "HF_HOME": "/home/me/gpu-jobs/shared/hf",
        "UV_CACHE_DIR": "/home/me/gpu-jobs/shared/uv",
    }
    colab = Host("colab-l4", "root@colab", "/content/gpu-jobs", ("/usr/bin",), {"kind": "colab"})
    assert colab.host_env == {"UV_LINK_MODE": "copy"}


def test_probe_refuses_below_min_free_gib(world, capsys) -> None:  # type: ignore[no-untyped-def]
    hosts_file = world.repo().hosts_file
    hosts = json.loads(hosts_file.read_text())
    hosts["hosts"]["box"]["min_free_gib"] = 150
    hosts_file.write_text(json.dumps(hosts))
    job = world.repo_root / "small.json"
    job.write_text(
        json.dumps(
            {
                "name": "small",
                "setup_script": "setup.sh",
                "run_script": "run.sh",
                "download_to": ".local/work/small",
                "uploads": [],
            }
        )
    )
    remote = FakeRemote().reply("echo up", 0, "up\ntier=box\n  79G\n")
    ctx = host.Ctx(world.repo(), job, remote=remote)
    with pytest.raises(SystemExit):
        host.probe(ctx)
    assert "min_free_gib=150" in capsys.readouterr().err
    assert not any("nvidia-smi" in call for call in remote.calls)


def test_clean_uv_cache_skips_when_busy_and_runs_when_idle(world, capsys) -> None:  # type: ignore[no-untyped-def]
    busy = FakeRemote().reply("squeue -h -o %i", 0, "101\n")
    assert clean_uv_cache(world.repo(), remote=busy) == 0
    assert not any("uv cache clean" in c for c in busy.calls)
    assert "skipping uv cache clean" in capsys.readouterr().out

    idle = FakeRemote().reply("squeue -h -o %i", 0, "").reply("uv cache clean", 0, "Removed 45 GiB")
    assert clean_uv_cache(world.repo(), remote=idle, dry_run=True) == 0
    assert not any("uv cache clean" in c for c in idle.calls)
    assert "would run" in capsys.readouterr().out

    assert clean_uv_cache(world.repo(), remote=idle, dry_run=False) == 0
    assert any("uv cache clean" in c for c in idle.calls)


def test_assets_prune_keeps_newest_two_verified(world, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    seen: list[str] = []

    class FakeRunner:
        def run(self, argv: list[str], **kwargs: Any) -> subprocess.CompletedProcess[bytes]:
            cmd = argv[-1]
            seen.append(cmd)
            if "VERIFIED" in cmd:
                out = (
                    b"2026-12-01T00:00:00Z layer/v1\n"
                    b"2026-12-05T00:00:00Z layer/v2\n"
                    b"2026-12-10T00:00:00Z layer/v3\n"
                )
                return subprocess.CompletedProcess(argv, 0, out, b"")
            return subprocess.CompletedProcess(argv, 0, b"", b"")

    monkeypatch.setattr(processes, "runner", FakeRunner())
    dry = assets.prune(world.repo(), keep=2, dry_run=True)
    assert "would remove" in dry and "layer/v1" in dry
    assert "layer/v2" not in dry and "layer/v3" not in dry
    assert not any("rm -rf" in c for c in seen)

    applied = assets.prune(world.repo(), keep=2, dry_run=False)
    assert "removing" in applied and "layer/v1" in applied
    assert any("rm -rf --" in c and "layer/v1" in c for c in seen)


def test_status_warns_on_low_disk_budget_and_untagged_folder(world) -> None:  # type: ignore[no-untyped-def]
    hosts_file = world.repo().hosts_file
    hosts = json.loads(hosts_file.read_text())
    hosts["hosts"]["box"]["min_free_gib"] = 150
    hosts["hosts"]["box"]["soft_budget_gib"] = 200
    hosts_file.write_text(json.dumps(hosts))
    remote = FakeRemote().reply(
        "free -g",
        0,
        "tier=box\nMem: 56 10 46\n 90G\ndisk_used 250G\nuntagged stray-dir\n-- queue\n-- runs\n",
    )
    out = status.status(world.repo(), remote=remote)
    assert "WARNING: host box free disk (90G) is below floor (150G)" in out
    assert "over soft_budget_gib=200G" in out
    assert not any("nvidia-smi" in call for call in remote.calls)
    assert "untagged top-level folder" in out and "stray-dir" in out


def test_doctor_disk_hygiene_warnings() -> None:
    from vibes_scheduler import spec

    clean = spec.disk_hygiene_warnings({}, {"setup.sh": "uv sync\n", "run.sh": "mv $c $OUT/sel\n"})
    assert clean == []
    bad = spec.disk_hygiene_warnings(
        {"env": {"UV_LINK_MODE": "copy"}},
        {
            "setup.sh": "export UV_LINK_MODE=copy\n",
            "run.sh": 'dest="/workspace/job/out/$name"\ncp -r "$run" "$OUT.tmp/checkpoints"\n',
        },
    )
    assert len(bad) == 3
    assert any("UV_LINK_MODE=copy" in w for w in bad)
    assert any("checkpoints/" in w for w in bad)
