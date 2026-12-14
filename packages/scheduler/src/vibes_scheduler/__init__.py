"""vibes-scheduler: portable job launching for a repo with a host (docs/scheduler.md).

The public surface, by what a caller asks:
- which repo, hosts and assets: `Repo` (from `scheduler.json`), `Host`
- run one job: `Ctx`, then `commands.run | pull | stop | clean | status`
- is the job file allowed: `spec.checkpoint_problem | held | plan_problems | asset_env`
- replicas by version: `assets.make_manifest | push | status`
- the ledger: `booking.busy_line | free_line | open_busy`
- tests without ssh: `ssh.LocalShell`
"""

from .colab import ColabRemote
from .host import Ctx
from .repo import Host, Repo
from .ssh import LocalShell, Remote, Session

__all__ = ["ColabRemote", "Ctx", "Host", "LocalShell", "Remote", "Repo", "Session"]
