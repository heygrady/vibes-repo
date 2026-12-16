"""Portable volume transports: `tailscale-volume` direct asset resolution and `google-drive`
staging (`rclone` on SSH/cloud hosts, native mount on Colab).

Every volume organizes by `projects/<repo>/` and carries the same `asset.json` contract (ADR 0005).
"""

from __future__ import annotations

import json
import shlex
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from .repo import Host, Repo


def resolve_tailscale_asset(
    conf: Host,
    repo_label: str,
    asset_name: str,
    version: str,
    asset_spec: dict[str, Any],
    fallback_home: str,
) -> tuple[str, bool]:
    """Return `(path_on_host, is_direct_volume)`.

    When the host mounts `tailscale_volume` and the asset does not opt into `hot_copy: true`
    (NVMe IOPS required), resolve directly under `<tailscale_volume>/projects/<repo>/assets/...`
    instead of duplicating a local replica under `fallback_home`.
    """
    if conf.tailscale_volume and not bool(asset_spec.get("hot_copy", False)):
        sub = str(asset_spec.get("tailscale_path") or f"assets/{asset_name}/{version}").lstrip("/")
        return f"{conf.tailscale_volume}/projects/{repo_label}/{sub}", True
    return f"{fallback_home}/{asset_name}/{version}", False


@dataclass(frozen=True)
class GDriveTarget:
    """One `google-drive/projects/<repo>/...` location, usable via Colab mount or rclone."""

    repo_label: str
    relative: str  # e.g. "inputs/dataset@abc123" or "runs/my-run"
    remote: str = "gdrive"
    mount_root: str | None = None

    @property
    def project_rel(self) -> str:
        rel = self.relative.strip("/")
        return f"projects/{self.repo_label}/{rel}" if rel else f"projects/{self.repo_label}"

    @property
    def rclone_spec(self) -> str:
        return f"{self.remote}:{self.project_rel}"

    @property
    def mounted_path(self) -> str | None:
        return f"{self.mount_root}/{self.project_rel}" if self.mount_root else None


def gdrive_target(
    repo: Repo,
    conf: Host,
    relative: str,
    *,
    remote: str | None = None,
) -> GDriveTarget:
    """Build a portable Google Drive target for `repo` on `conf`."""
    return GDriveTarget(
        repo_label=repo.label,
        relative=relative,
        remote=(remote or conf.rclone_remote or "gdrive").rstrip(":"),
        mount_root=conf.gdrive_mount,
    )


def gdrive_asset_record(
    owner: str,
    purpose: str,
    *,
    designation: str = "scratch",
    lease_days: int = 7,
    today: date | None = None,
) -> str:
    """Return canonical `asset.json` text for a folder under `google-drive/projects/<repo>/`."""
    base = today or date.today()
    record: dict[str, Any] = {
        "designation": designation,
        "owner": owner,
        "purpose": purpose,
    }
    if designation in ("scratch", "checkout"):
        record["lease"] = {
            "who": "vibes-scheduler gdrive",
            "why": purpose,
            "until": (base + timedelta(days=lease_days)).isoformat(),
        }
    return json.dumps(record, indent=2) + "\n"


def gdrive_stage_command(local_src: str, target: GDriveTarget, *, dry_run: bool = False) -> str:
    """Shell command to copy compact shards to Google Drive (rclone or direct mount copy)."""
    if target.mounted_path:
        q_src, q_dst = shlex.quote(local_src), shlex.quote(target.mounted_path)
        prefix = "echo [dry-run] " if dry_run else ""
        return f"{prefix}mkdir -p {q_dst} && {prefix}cp -a {q_src}/. {q_dst}/"
    flag = " --dry-run" if dry_run else ""
    return f"rclone copy{flag} {shlex.quote(local_src)} {shlex.quote(target.rclone_spec)}"


def gdrive_pull_command(target: GDriveTarget, local_dst: str, *, dry_run: bool = False) -> str:
    """Shell command to pull verified outputs from Google Drive (rclone or direct mount copy)."""
    if target.mounted_path:
        q_src, q_dst = shlex.quote(target.mounted_path), shlex.quote(local_dst)
        prefix = "echo [dry-run] " if dry_run else ""
        return f"{prefix}mkdir -p {q_dst} && {prefix}cp -a {q_src}/. {q_dst}/"
    flag = " --dry-run" if dry_run else ""
    return f"rclone copy{flag} {shlex.quote(target.rclone_spec)} {shlex.quote(local_dst)}"
