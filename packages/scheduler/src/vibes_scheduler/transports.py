"""Portable volume transports: `tailscale-volume` direct asset resolution and `google-drive`
staging (`rclone` on SSH/cloud hosts, native mount on Colab).

Every volume organizes by `projects/<repo>/` and carries the same `asset.json` contract (ADR 0005).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Any

from vibes_store import drive

from .log import die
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
    base: str | None = None  # the repo's folder from where the host's login starts (`drive_root`)

    @property
    def project_rel(self) -> str:
        base = f"projects/{self.repo_label}" if self.base is None else self.base
        return "/".join(p for p in (base, self.relative.strip("/")) if p)

    @property
    def rclone_spec(self) -> str:
        return f"{self.remote}:{self.project_rel}"

    @property
    def mounted_path(self) -> str | None:
        return f"{self.mount_root}/{self.project_rel}" if self.mount_root else None

    def volume(self, run: drive.Run | None = None) -> drive.DriveVolume:
        """The target as a `vibes_store.drive` volume: the host's mount, else rclone."""
        return drive.volume(
            mount=self.mount_root, remote=self.remote, path=self.project_rel, run=run
        )


def gdrive_target(
    repo: Repo,
    conf: Host,
    relative: str,
    *,
    remote: str | None = None,
) -> GDriveTarget:
    """Build a portable Google Drive target for `repo` on `conf`."""
    folder = f"projects/{repo.label}"
    base = conf.from_drive_root(folder)
    if base is None:
        die(f"{conf.name}'s Drive login starts at {conf.drive_root}: {folder} is not under it")
    return GDriveTarget(
        repo_label=repo.label,
        relative=relative,
        remote=(remote or conf.rclone_remote or "gdrive").rstrip(":"),
        mount_root=conf.gdrive_mount,
        base=base,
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
    return target.volume().copy_in_command(local_src, dry_run=dry_run)


def gdrive_pull_command(target: GDriveTarget, local_dst: str, *, dry_run: bool = False) -> str:
    """Shell command to pull verified outputs from Google Drive (rclone or direct mount copy)."""
    return target.volume().copy_out_command("", local_dst, dry_run=dry_run)
