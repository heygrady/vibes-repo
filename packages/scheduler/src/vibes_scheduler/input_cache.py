"""`clean` for a host's Drive input cache (`<root>/drive-cache/<folder>/<key>`).

A Drive job evicts what no run has used for `CACHE_DAYS` when it fetches its own inputs
(`drive_host.Job.evict`), so on a machine that runs few jobs the last one's inputs would stay for
good. This is the same rule from the launcher's side, part of `clean --older-than` and of the pass
after a job. An input some run still links to stays, and so does a download that began lately.
"""

from __future__ import annotations

import shlex

from .drive_host import CACHE_DAYS
from .drive_spec import CACHE
from .log import say
from .repo import Repo
from .retention import linked_into
from .ssh import Remote, Session

MINUTES = CACHE_DAYS * 1440


def unused(folder: str) -> str:
    """Shell test: the entry was last used, or its unfinished download last tried, too long ago."""
    q = shlex.quote(folder)
    return (
        f'm={q}/used; [ -f "$m" ] || m={q}/lock; [ -n "$(find "$m" -mmin +{MINUTES} 2>/dev/null)" ]'
    )


def clean_inputs(
    repo: Repo, host: str | None = None, remote: Remote | None = None, dry_run: bool = False
) -> int:
    """Remove the cached inputs no run has used for `CACHE_DAYS`, each said with its size."""
    conf = repo.host(host)
    probe = Session(repo.state, f"host-{conf.name}-retention", remote or conf.remote())
    cache = f"{conf.root}/{CACHE}"
    script = (
        f"cd {shlex.quote(cache)} 2>/dev/null || exit 0; "
        "for d in */*/; do d=${d%/}; "
        '[ -d "$d" ] && [ ! -L "$d" ] && [ ! -L "${d%%/*}" ] || continue; '
        'm="$d/used"; [ -f "$m" ] || m="$d/lock"; '
        f'[ -n "$(find "$m" -mmin +{MINUTES} 2>/dev/null)" ] && '
        'echo "$(du -sk "$d" | cut -f1) $d"; done; true'
    )
    rc, out = probe.run(script, 300)
    if rc != 0:
        say(f"cannot read the Drive cache on {conf.name}; nothing removed from it")
        return rc
    for line in out.splitlines():
        kib, _, entry = line.partition(" ")
        folder = f"{cache}/{entry}"
        links = linked_into(probe, conf.root, folder)
        if links is None or links:
            why = "cannot look for links into it" if links is None else f"{links[0]} uses it"
            say(f"kept a cached input: {entry}: {why}")
            continue
        size = f"{int(kib) / 2**20:.1f} GiB, unused for {CACHE_DAYS} days"
        say(f"{'would remove' if dry_run else 'removing'} a cached input: {entry} ({size})")
        if not dry_run:  # looked at again: a job may have taken it up meanwhile
            gone = f"rm -rf -- {shlex.quote(folder)}"
            parent = shlex.quote(folder.rsplit("/", 1)[0])
            probe.run(f"{unused(folder)} && {gone} && rmdir {parent} 2>/dev/null; true", 600)
    return 0
