"""A repo that uses the scheduler: its root, hosts file and asset registry, from `scheduler.json`.

Nothing here is module-level: every command takes a `Repo`, so two repos (or a test's temp folder)
never share a path. Paths in `scheduler.json` are relative to the repo root.

```json
{
  "hosts": "tools/rented-gpu/hosts.json",
  "assets": "tools/rented-gpu/assets.json",
  "state": ".local/rented-gpu",
  "name": "football-scans",
  "environments": "vibes.json",
  "pullRecord": {"workRoot": ".local/work/gpu-host", "leaseDays": 7},
  "yield": {"prefix": "marker-parity-", "shared": "shared/marker-parity/out/marker"},
  "requirePlan": false,
  "relativeDownloads": false,
  "requireDrive": false
}
```

`requirePlan` refuses a job whose resource plan fields are missing (else a warning);
`relativeDownloads` refuses an absolute `download_to` (else a warning); `requireDrive` refuses a job
whose results would be relayed through this machine on a host that reaches Drive (else a warning).
Only `hosts` is required.
`workspaceData` is an optional file `{"data": {"<uv package>": ["<repo path>", ...]}}` naming
runtime folders (not uv members yet) that a `workspace` upload carries with that package.
`name` (default: the folder's name) prefixes container image tags.
`environments` is the file whose `environments.<key>.host` names a machine for a hosts entry given
as `user` plus `environment` instead of `ssh`.
"""

from __future__ import annotations

import json
import shlex
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import local_host, pod_entry
from .log import die, say
from .ssh import SSH_OPTIONS, LocalRemote, Remote

CONFIG_NAME = "scheduler.json"
# `slurm` (the default): jobs go through sbatch. `colab`: a Colab VM over colab-cli, detached
# process control, session lifecycle. `ssh`: any machine over plain ssh (a rented pod), detached
# process control like Colab, never stopped or torn down by the scheduler. `runpod`: a pod the
# scheduler books for one run and ends (docs/runpod.md); while it is up, an ssh machine.
# `local`: the machine this runs on, no ssh; only ever used when named (docs/scheduler.md).
HOST_KINDS = ("slurm", "colab", "ssh", "runpod", "local")
LOCAL_PATH = ("/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin")


@dataclass(frozen=True)
class PullRecord:
    """Pulled outputs under `work_root/<job>` get an `asset.json` with a lease (storage policy)."""

    work_root: str
    lease_days: int = 7
    designation: str = "scratch"


@dataclass(frozen=True)
class YieldSignal:
    """Cooperative yield: submitting any job not named `<prefix>*` touches `<signal>` in the
    folder `<root>/<shared>` while a `<prefix>*` job runs, so a background job steps aside."""

    prefix: str
    shared: str
    signal: str = "YIELD"


@dataclass(frozen=True)
class Host:
    name: str
    ssh: str
    root: str
    path: tuple[str, ...]
    raw: dict[str, Any]
    drive_folder: str = ""  # the repo's folder in My Drive (`Repo.drive_folder`)

    @property
    def kind(self) -> str:
        return str(self.raw.get("kind") or "slurm")

    @property
    def is_colab(self) -> bool:
        """A Colab VM: sessions, `ColabRemote`, the Drive mount, `auto_stop`."""
        return self.kind == "colab"

    @property
    def is_ssh(self) -> bool:
        """A plain ssh machine with no Slurm, a booked pod included: one job at a time."""
        return self.kind in ("ssh", "runpod")

    @property
    def is_runpod(self) -> bool:
        """A pod the scheduler books and ends (pods.py)."""
        return self.kind == "runpod"

    @property
    def is_local(self) -> bool:
        """This machine: no ssh, one job at a time, never used unless named."""
        return self.kind == "local"

    @property
    def is_detached(self) -> bool:
        """No Slurm on the host: the driver runs as a detached process with a PID file
        (detached.py), and nothing reads squeue, sacct or Slurm's cgroups."""
        return self.kind in ("colab", "ssh", "runpod", "local")

    @property
    def port(self) -> int | None:
        """The ssh port (`port` in the entry), when not 22 or an ssh config alias's own."""
        raw = self.raw.get("port")
        return int(raw) if raw not in (None, "") else None

    @property
    def ssh_options(self) -> tuple[str, ...]:
        """The ssh options for this host: the shared ones, the port, and for an `ssh` host
        `StrictHostKeyChecking=accept-new` (a fresh pod's key is learned once, a changed one
        still refuses)."""
        extra: tuple[str, ...] = ("-p", str(self.port)) if self.port else ()
        if self.is_ssh:
            extra += ("-o", "StrictHostKeyChecking=accept-new")
        return (*SSH_OPTIONS, *extra)

    def remote(self) -> Remote:
        """The plain-ssh `Remote` for this host, or this machine's own shell (Colab hosts use
        `colab.ColabRemote`)."""
        if self.is_local:
            return LocalRemote(path=self.path)
        return Remote(self.ssh, self.ssh_options)

    @property
    def rsync_shell(self) -> str:
        """rsync's `-e`: the same ssh command line, port included."""
        return shlex.join(["ssh", *self.ssh_options])

    def asset_home(self, registry_home: str) -> str:
        """Where verified replicas live on this host: `assets_home` in the entry, else the
        registry's `home` on a Slurm host, else `<root>/assets` on a detached host (the
        registry's `home` names the Slurm machine's disk)."""
        if self.assets_home:
            return self.assets_home
        return f"{self.root}/assets" if self.is_detached else registry_home

    @property
    def colab_gpu(self) -> str | None:
        return str(self.raw.get("gpu") or "").strip() or None

    @property
    def colab_tpu(self) -> str | None:
        return str(self.raw.get("tpu") or "").strip() or None

    @property
    def colab_high_mem(self) -> bool:
        return bool(self.raw.get("high_mem", False))

    @property
    def colab_fallback_gpus(self) -> tuple[str, ...]:
        return tuple(str(g) for g in (self.raw.get("fallback_gpus") or ()) if g)

    @property
    def colab_auto_stop(self) -> bool:
        return bool(self.raw.get("auto_stop", True))

    @property
    def colab_timeout(self) -> float:
        return float(self.raw.get("provision_timeout_s", 90.0))

    @property
    def assets_home(self) -> str | None:
        return str(self.raw.get("assets_home") or "").strip() or None

    @property
    def host_core(self) -> str | None:
        """The `host-core` executable on the host (`host_core` in the entry: an absolute path, or
        a name on the entry's `path`): the driver samples runs with it, pull and status judge."""
        return str(self.raw.get("host_core") or "").strip() or None

    @property
    def uv_link_mode(self) -> str:
        """Host-owned `UV_LINK_MODE` (hardlink on persistent hosts, copy on Colab, clone on a
        Mac: no extra disk, and a job can never write into the owner's uv cache)."""
        default = "copy" if self.is_colab else "clone" if self.is_local else "hardlink"
        return str(self.raw.get("uv_link_mode") or default).strip()

    @property
    def hf_home(self) -> str | None:
        """Optional single shared `HF_HOME` on the host, injected into every job's env."""
        return str(self.raw.get("hf_home") or "").strip() or None

    @property
    def uv_cache_dir(self) -> str | None:
        """The one shared `UV_CACHE_DIR` on the host, injected into every job's env. On this
        machine it is uv's own: a job that kept another would download every package again."""
        default = str(Path.home() / ".cache/uv") if self.is_local else ""
        return str(self.raw.get("uv_cache_dir") or default).strip() or None

    @property
    def min_free_gib(self) -> float | None:
        """Optional host free-space floor in GiB (warn in status, refuse submit below floor)."""
        raw = self.raw.get("min_free_gib")
        return float(raw) if raw is not None else None

    def _limit(self, name: str, *, local: float | None, slurm: float | None) -> float | None:
        """A disk limit in GiB: the entry's (0: none), else by kind. A rented or Colab machine
        has none: its disk goes with it."""
        raw = self.raw.get(name)
        if raw is not None:
            return float(raw) or None
        return local if self.is_local else slurm if self.kind == "slurm" else None

    @property
    def cache_budget_gib(self) -> float | None:
        """What the Drive input cache may hold (docs/disk-budget.md)."""
        return self._limit("cache_budget_gib", local=10, slurm=150)

    @property
    def max_fetch_gib(self) -> float | None:
        """What one job may download without naming a size in its spec."""
        return self._limit("max_fetch_gib", local=2, slurm=50)

    @property
    def drive_cache(self) -> str:
        """The Drive input cache. Repos sharing a machine name one folder (`drive_cache`), so an
        input is held once and one budget covers it."""
        return str(self.raw.get("drive_cache") or f"{self.root}/drive-cache").rstrip("/")

    @property
    def disk_limits(self) -> dict[str, str]:
        """The limits as the host's helpers read them (`budget_host.Limits`)."""
        floor = self.min_free_gib if self.min_free_gib is not None else 15 if self.is_local else 10
        limits = {"DISK_FLOOR_GIB": floor, "CACHE_BUDGET_GIB": self.cache_budget_gib,
                  "MAX_FETCH_GIB": self.max_fetch_gib}  # fmt: skip
        return {k: f"{v:g}" for k, v in limits.items() if v is not None}

    @property
    def retention(self) -> str:
        """Age past which `clean --older-than` deletes runs on this host (default 7d)."""
        return str(self.raw.get("retention") or "7d").strip()

    @property
    def trial_retention(self) -> str:
        """Age past which a smoke or burn-in run folder is scratch (default 1d)."""
        return str(self.raw.get("trial_retention") or "1d").strip()

    @property
    def filed_retention(self) -> str:
        """Age past which a full run whose results are on Drive or pulled goes (default 3d)."""
        return str(self.raw.get("filed_retention") or "3d").strip()

    @property
    def budget_gib(self) -> float | None:
        """This repo's disk budget on the host: over it, no new full run (docs/disk-budget.md)."""
        raw = self.raw.get("budget_gib")
        return float(raw) if raw is not None else None

    @property
    def host_budget_gib(self) -> float | None:
        """The budget of everything under `host_root`, whichever repo wrote it."""
        raw = self.raw.get("host_budget_gib")
        return float(raw) if raw is not None else None

    @property
    def host_root(self) -> str:
        """The folder `host_budget_gib` covers and links are looked for under (default: `root`)."""
        return str(self.raw.get("host_root") or self.root).rstrip("/")

    @property
    def soft_budget_gib(self) -> float | None:
        """Optional per-repo soft disk budget in GiB, reported by `status`."""
        raw = self.raw.get("soft_budget_gib")
        return float(raw) if raw is not None else None

    @property
    def tailscale_volume(self) -> str | None:
        """Optional mounted `tailscale-volume` root on this host (e.g. `/mnt/tailscale-volume`),
        allowing read-only assets to resolve directly without duplicating onto local NVMe."""
        return str(self.raw.get("tailscale_volume") or "").strip().rstrip("/") or None

    @property
    def gdrive_mount(self) -> str | None:
        """Optional native Google Drive mount root (Colab: `/content/drive/MyDrive`)."""
        default = "/content/drive/MyDrive" if self.is_colab else ""
        return str(self.raw.get("gdrive_mount") or default).strip().rstrip("/") or None

    @property
    def rclone_remote(self) -> str | None:
        """Optional rclone remote name for Google Drive (e.g. `gdrive`)."""
        return str(self.raw.get("rclone_remote") or "").strip().rstrip(":") or None

    @property
    def drive_root(self) -> str:
        """The folder of My Drive this host's login (or mount) starts at; empty: My Drive itself.
        The Mac's `gdrive:` may start inside one repo's folder (`projects/football-scans`)."""
        return str(self.raw.get("drive_root") or "").strip().strip("/")

    def from_drive_root(self, folder: str) -> str | None:
        """A My Drive folder as this host's login spells it (empty: the login starts there), or
        None when the login starts somewhere the folder is not under."""
        start = self.drive_root
        if not start or folder == start:
            return "" if start else folder
        return folder.removeprefix(start + "/") if folder.startswith(start + "/") else None

    @property
    def drive_path(self) -> str | None:
        """The repo's own Drive folder, by `from_drive_root`."""
        return self.from_drive_root(self.drive_folder)

    @property
    def host_env(self) -> dict[str, str]:
        """Host-owned environment defaults injected before job-level env."""
        env = {"UV_LINK_MODE": self.uv_link_mode}
        if self.hf_home:
            env["HF_HOME"] = self.hf_home
        if self.uv_cache_dir:
            env["UV_CACHE_DIR"] = self.uv_cache_dir
        return env


@dataclass(frozen=True)
class Repo:
    root: Path
    hosts_file: Path
    assets_file: Path | None = None
    state_dir: Path | None = None
    name: str = ""
    environments_file: Path | None = None
    pull_record: PullRecord | None = None
    yield_signal: YieldSignal | None = None
    require_plan: bool = False
    relative_downloads: bool = False
    require_drive: bool = False
    download_resolver: str | None = None  # "package.module:function" (repo, job) -> Path
    drive_root: str | None = None  # the repo's folder in My Drive (`driveRoot`)
    workspace_data_file: Path | None = None  # runtime folders per uv package (workspace.py)

    @property
    def state(self) -> Path:
        return self.state_dir or self.root / ".local" / "scheduler"

    @property
    def label(self) -> str:
        return self.name or self.root.name

    @property
    def drive_folder(self) -> str:
        """The repo's folder in My Drive: `driveRoot`, else `projects/<name>`."""
        return (self.drive_root or f"projects/{self.label}").strip("/")

    @classmethod
    def load(cls, root: Path) -> Repo:
        path = root / CONFIG_NAME
        if not path.exists():
            die(f"no {CONFIG_NAME} in {root}; docs/adopting.md says what it holds")
        conf = json.loads(path.read_text())
        if "hosts" not in conf:
            die(f"{path} names no `hosts` file")

        def rel(key: str) -> Path | None:
            return root / conf[key] if conf.get(key) else None

        record, sig = conf.get("pullRecord"), conf.get("yield")
        return cls(
            root=root,
            hosts_file=root / conf["hosts"],
            assets_file=rel("assets"),
            state_dir=rel("state"),
            name=conf.get("name", root.name),
            environments_file=rel("environments"),
            pull_record=PullRecord(
                record["workRoot"], record.get("leaseDays", 7), record.get("designation", "scratch")
            )
            if record
            else None,
            yield_signal=YieldSignal(sig["prefix"], sig["shared"], sig.get("signal", "YIELD"))
            if sig
            else None,
            require_plan=bool(conf.get("requirePlan", False)),
            relative_downloads=bool(conf.get("relativeDownloads", False)),
            require_drive=bool(conf.get("requireDrive", False)),
            download_resolver=conf.get("downloadResolver"),
            drive_root=conf.get("driveRoot"),
            workspace_data_file=rel("workspaceData"),
        )

    @classmethod
    def find(cls, start: Path | None = None) -> Repo:
        """The nearest folder upward from `start` (default: the cwd) holding a scheduler.json."""
        here = (start or Path.cwd()).resolve()
        for folder in (here, *here.parents):
            if (folder / CONFIG_NAME).exists():
                return cls.load(folder)
        die(f"no {CONFIG_NAME} in {here} or above; run from the repo or pass --repo")

    def hosts(self) -> dict[str, Any]:
        return json.loads(self.hosts_file.read_text())

    def host(self, name: str | None = None) -> Host:
        data = self.hosts()
        asked, name = name, name or data["default"]
        if name not in data["hosts"]:
            die(f"unknown host {name!r}; {self.hosts_file.name} lists {sorted(data['hosts'])}")
        conf = dict(data["hosts"][name])
        kind = str(conf.get("kind") or "slurm")
        if kind not in HOST_KINDS:
            die(f"host {name!r} has kind {kind!r}; known kinds: {', '.join(HOST_KINDS)}")
        if kind == "colab":
            root = str(conf.get("root") or "/content/gpu-jobs")
            path = tuple(conf.get("path") or ("/usr/local/bin", "/usr/bin", "/bin"))
            return Host(name, "root@colab", root, path, conf, self.drive_folder)
        if kind == "runpod":
            try:
                ssh, root, path, conf = pod_entry.place(self.state, name, conf)
            except ValueError as e:
                die(f"host {name!r}: {e}")
            return Host(name, ssh, root, path, conf, self.drive_folder)
        if kind == "local":
            if not asked:
                die(f"{name!r} is this machine, never a default: name it with `--host {name}`")
            root = str((self.root / (conf.get("root") or ".local/jobs")).absolute())
            unsafe = local_host.root_problem(Path(root), self.root)
            if unsafe:
                die(f"host {name!r}: {unsafe}")
            path = tuple(str(Path(p).expanduser()) for p in conf.get("path") or LOCAL_PATH)
            # `~` reaches a job quoted, so no shell would expand it: uv made a folder named `~`
            for key in ("host_core", "uv_cache_dir", "hf_home"):
                if conf.get(key):
                    conf[key] = str(Path(str(conf[key])).expanduser())
            return Host(name, "this machine", root, path, conf, self.drive_folder)
        target = self.ssh_target(name, conf)
        return Host(name, target, conf["root"], tuple(conf["path"]), conf, self.drive_folder)

    def ssh_target(self, name: str, conf: dict[str, Any]) -> str:
        """`ssh` as written, else `<user>@<machine>` with the machine named by the environments
        file (`environments[<environment>].host`): the one place a machine is named."""
        if conf.get("ssh"):
            return str(conf["ssh"])
        env, user = conf.get("environment"), conf.get("user")
        if not env or not user:
            die(f"host {name!r} needs `ssh`, or `user` and `environment` (a key there)")
        if not self.environments_file:
            die(f"host {name!r} names an environment but {CONFIG_NAME} has no `environments` file")
        found = json.loads(self.environments_file.read_text()).get("environments", {})
        machine = found.get(env, {}).get("host")
        if not machine:
            die(f"{self.environments_file.name} has no environments[{env!r}].host (host {name!r})")
        return f"{user}@{machine}"

    def download_root(self, job: dict[str, Any]) -> Path:
        """Where a job's outputs land locally: `download_to` under the repo root, or the repo's
        own resolver. An absolute or `~` path is a machine path in a job file: refused under
        `relativeDownloads`, else warned about."""
        raw = str(job["download_to"])
        if Path(raw).is_absolute() or raw.startswith("~"):
            msg = f"download_to {raw!r} is a machine path; job files name repo-relative paths"
            if self.relative_downloads:
                die(msg)
            say(f"warning: {msg}")
        if self.download_resolver:
            module, _, func = self.download_resolver.partition(":")
            sys.path.insert(0, str(self.root))
            import importlib

            return Path(getattr(importlib.import_module(module), func)(self, job))
        return self.root / raw
