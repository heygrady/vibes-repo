"""Design goal: `tailscale-volume` resolves read-only assets directly without local NVMe
duplication (unless `hot_copy: true`), and `google-drive` targets resolve cleanly for both Colab
native mounts and rclone hosts with canonical `asset.json` records."""

from __future__ import annotations

import json
from datetime import date

from vibes_scheduler.repo import Host
from vibes_scheduler.transports import (
    gdrive_asset_record,
    gdrive_pull_command,
    gdrive_stage_command,
    gdrive_target,
    resolve_tailscale_asset,
)


def test_tailscale_volume_direct_resolution_and_hot_copy_opt_in() -> None:
    host = Host(
        "gpu",
        "me@gpu",
        "/home/me/gpu-jobs",
        ("/usr/bin",),
        {"tailscale_volume": "/mnt/tailscale-volume"},
    )
    direct, is_direct = resolve_tailscale_asset(
        host, "tecmo", "stage-d-docs", "v2", {}, "/home/me/gpu-jobs/assets"
    )
    assert is_direct is True
    assert direct == "/mnt/tailscale-volume/projects/tecmo/assets/stage-d-docs/v2"

    hot, is_hot_direct = resolve_tailscale_asset(
        host, "tecmo", "hot-sqlite", "v1", {"hot_copy": True}, "/home/me/gpu-jobs/assets"
    )
    assert is_hot_direct is False
    assert hot == "/home/me/gpu-jobs/assets/hot-sqlite/v1"


def test_gdrive_target_colab_mount_vs_rclone(world) -> None:  # type: ignore[no-untyped-def]
    repo = world.repo()
    colab = Host("colab-l4", "root@colab", "/content/gpu-jobs", ("/usr/bin",), {"kind": "colab"})
    ct = gdrive_target(repo, colab, "inputs/ds@abc123")
    assert ct.mounted_path == f"/content/drive/MyDrive/projects/{repo.label}/inputs/ds@abc123"
    assert "cp -a" in gdrive_stage_command("/tmp/in", ct)
    assert "[dry-run]" in gdrive_pull_command(ct, "/tmp/out", dry_run=True)

    slurm = Host("gpu", "me@gpu", "/home/me/gpu-jobs", ("/usr/bin",), {"rclone_remote": "mygdrive"})
    st = gdrive_target(repo, slurm, "runs/r1")
    assert st.mounted_path is None
    assert st.rclone_spec == f"mygdrive:projects/{repo.label}/runs/r1"
    assert "rclone copy --dry-run" in gdrive_stage_command("/tmp/in", st, dry_run=True)
    assert "rclone copy " in gdrive_pull_command(st, "/tmp/out")


def test_gdrive_asset_record_includes_lease_for_scratch() -> None:
    parsed = json.loads(
        gdrive_asset_record(
            "tecmo, training",
            "identity-v3 inputs",
            designation="scratch",
            lease_days=7,
            today=date(2026, 12, 16),
        )
    )
    assert parsed["designation"] == "scratch"
    assert parsed["lease"]["until"] == "2026-12-23"
