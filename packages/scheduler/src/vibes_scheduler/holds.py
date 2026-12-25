"""What keeps a run folder on a host past the retention rules (docs/storage.md#holds).

A hold is `<run>/HOLD` on the host: the last day it lasts, then why. A hold on a name pattern
covers runs not made yet, so it is a line (pattern, last day, why) in `<repo folder>/HOLDS`.
Every deletion goes through `safe_delete`, which refuses a held folder. The other wait is for a
full run with no copy on Drive: the pass that would remove it writes `<run>/NO_DRIVE_COPY` (when)
and leaves it for a day. Neither file changes the folder's age.
"""

from __future__ import annotations

import datetime as dt
import fnmatch
import re
import shlex
from collections.abc import Sequence
from dataclasses import dataclass

from .log import die, say
from .repo import Host
from .ssh import Session

HOLD = "HOLD"
PATTERNS = "HOLDS"
MARK = "NO_DRIVE_COPY"
MAX_DAYS = 14
WAIT_S = 86400  # from the listing to the removal, at least
RUN = re.compile(r"^[A-Za-z0-9._-]+$")
PATTERN = re.compile(r"^[A-Za-z0-9._*?-]+$")
LITERALS = 3  # of a pattern, so that one `*` cannot hold a whole host


@dataclass(frozen=True)
class Hold:
    run_dir: str
    until: str  # YYYY-MM-DD, that day included
    why: str
    pattern: str = ""  # a name pattern; `run_dir` is then the folder whose HOLDS file says so

    def covers(self, path: str) -> bool:
        """`path` is the held run, inside it, or holds it."""
        path, held = path.rstrip("/"), self.run_dir
        if held.startswith(path + "/"):
            return True
        if path == held:
            return True
        if not self.pattern:
            return path.startswith(held + "/")
        if not path.startswith(held + "/"):
            return False
        parts = path[len(held) :].split("/")
        if "runs" not in parts:
            return False
        below = parts[parts.index("runs") + 1 :]
        return not below or fnmatch.fnmatchcase(below[0], self.pattern)

    @property
    def name(self) -> str:
        """What `--release` takes."""
        return self.pattern or self.run_dir.rsplit("/", 1)[1]

    def line(self) -> str:
        where = f"{self.run_dir}/runs/{self.pattern}" if self.pattern else self.run_dir
        return f"{where} held until {self.until}: {self.why}"


def read(sess: Session, top: str) -> list[Hold] | None:
    """The holds in force on runs under `top`; None when they could not be read."""
    q = shlex.quote(top)
    script = (
        f"find {q} -maxdepth 4 -type f -name {HOLD} -path '*/runs/*' 2>/dev/null | "
        'while read -r f; do printf \'%s\\t%s\\t%s\\n\' "$f" "$(sed -n 1p "$f")" '
        '"$(sed -n 2p "$f")"; done; '
        f"find {q} -maxdepth 2 -type f -name {PATTERNS} 2>/dev/null | "
        'while read -r f; do [ -r "$f" ] || exit 3; while read -r l; do '
        'printf \'%s\\t%s\\n\' "$f" "$l"; done < "$f"; done || exit 3; true'
    )
    rc, out = sess.run(script, 300)
    if rc != 0:
        return None
    today = dt.date.today().isoformat()
    found = []
    for line in out.splitlines():
        parts = line.split("\t")
        if len(parts) == 3 and parts[1] >= today:
            found.append(Hold(parts[0].removesuffix(f"/{HOLD}"), parts[1], parts[2]))
        elif len(parts) == 4 and parts[2] >= today:
            folder = parts[0].removesuffix(f"/{PATTERNS}")
            found.append(Hold(folder, parts[2], parts[3], parts[1]))
    return found


def keeping_age(run_dir: str, name: str, content: str) -> str:
    """Shell: write `<run_dir>/<name>` and leave the folder's modified time as it was, so the
    age rules see no change."""
    d, f = shlex.quote(run_dir), shlex.quote(f"{run_dir}/{name}")
    return (
        f"t=$(mktemp) && touch -r {d} \"$t\" && printf '%s\\n' {content} > {f} && "
        f'touch -r "$t" {f} {d}; rc=$?; rm -f "$t"; [ $rc = 0 ]'
    )


def is_pattern(name: str) -> bool:
    return "*" in name or "?" in name


def rewrite_patterns(root: str, pattern: str, add: str | None) -> str:
    """Shell: rewrite `<root>/HOLDS` without `pattern` and without lines past their day, then
    with `add` (until, why) when given. Fails on a release of a pattern that is not there."""
    f, p = shlex.quote(f"{root}/{PATTERNS}"), shlex.quote(pattern)
    keep = f"awk -F'\\t' -v p={p} -v d=\"$(date +%F)\" '$1 != p && $2 >= d' {f} > {f}.new"
    if add is None:
        found = f"awk -F'\\t' -v p={p} '$1 == p {{n=1}} END {{exit !n}}' {f}"
        return f"{found} && {keep} && mv {f}.new {f}"
    return f"touch {f} && {keep} && printf '%s\\t%s\\t%s\\n' {p} {add} >> {f}.new && mv {f}.new {f}"


def stop_if_held() -> str:
    """Shell, in a folder inside a run: end here (rc 0) when a hold in force covers it. For a
    deletion that does not go through `safe_delete`."""
    later = '[ ! "$u" \\< "$(date +%F)" ] && exit 0'
    return (
        'n=${PWD#*/runs/}; n=${n%%/*}; d=$PWD; while [ -n "$d" ]; do '
        f'if [ -f "$d/{HOLD}" ]; then u=$(head -1 "$d/{HOLD}"); {later}; fi; '
        f'if [ -f "$d/{PATTERNS}" ]; then while IFS="$(printf \'\\t\')" read -r p u w; do '
        f'case "$n" in $p) {later};; esac; done < "$d/{PATTERNS}"; fi; '
        "d=${d%/*}; done; "
    )


def until_problem(until: str) -> str | None:
    try:
        last = dt.date.fromisoformat(until)
    except ValueError:
        return f"--until {until!r} is not a date (YYYY-MM-DD)"
    days = (last - dt.date.today()).days
    if not 0 <= days <= MAX_DAYS:
        return f"--until is today or at most {MAX_DAYS} days ahead; hold it again later"
    return None


def set_holds(sess: Session, conf: Host, runs: Sequence[str], until: str, why: str) -> int:
    why = " ".join(why.split())
    if problem := until_problem(until) or (None if why else "--why says what settles it"):
        die(problem)
    failed = 0
    root = conf.root.rstrip("/")
    for name in runs:
        run_dir = f"{root}/runs/{name}"
        content = f"{shlex.quote(until)} {shlex.quote(why)}"
        if is_pattern(name):
            if not PATTERN.match(name) or len(name.replace("*", "").replace("?", "")) < LITERALS:
                say(f"not held: {name}: a pattern is a run name with `*` or `?`, and at least "
                    f"{LITERALS} other characters")  # fmt: skip
                failed += 1
                continue
            write = rewrite_patterns(root, name, content)
        elif not RUN.match(name) or sess.run(f"test -d {shlex.quote(run_dir)}", 30)[0] != 0:
            say(f"not held: {name}: no such run on {conf.name} (a pattern with `*` holds runs "
                "not made yet)")  # fmt: skip
            failed += 1
            continue
        else:
            write = keeping_age(run_dir, HOLD, content)
        if sess.run(write, 30)[0] != 0:
            say(f"not held: {name}: could not write the hold")
            failed += 1
        else:
            say(f"held {name} on {conf.name} until {until}: {why}")
    return 1 if failed else 0


def release(sess: Session, conf: Host, runs: Sequence[str]) -> int:
    failed = 0
    for name in runs:
        run_dir = f"{conf.root.rstrip('/')}/runs/{name}"
        d, f = shlex.quote(run_dir), shlex.quote(f"{run_dir}/{HOLD}")
        script = (
            f'test -f {f} && t=$(mktemp) && touch -r {d} "$t" && rm -f {f} && '
            f'touch -r "$t" {d} && rm -f "$t"'
        )
        if is_pattern(name):
            script = rewrite_patterns(conf.root.rstrip("/"), name, None)
        if not (PATTERN if is_pattern(name) else RUN).match(name) or sess.run(script, 30)[0] != 0:
            say(f"not released: {name}: no hold on such a run on {conf.name}")
            failed += 1
        else:
            say(f"released {name} on {conf.name}")
    return 1 if failed else 0


def refuse_if_held(sess: Session, conf: Host, run_dir: str) -> None:
    """For `clean JOB.json`: stop when this run is held, or the holds cannot be read."""
    found = read(sess, conf.host_root)
    if found is None:
        die(f"cannot read the holds on {conf.name}; nothing deleted")
    for h in found:
        if h.covers(run_dir):
            die(f"{h.line()}. `host hold --release '{h.name}'` ends it")


def how_to_file(conf: Host) -> str:
    """How to give a run its Drive copy and receipt by hand, run on the host."""
    if not (conf.rclone_remote and conf.drive_path is not None):
        return (
            f"{conf.name} has no Drive login: `pull` the run's outputs, copy them to Drive "
            "yourself, then `host hold` it or let it go"
        )
    dest = "/".join(p for p in (conf.drive_path, "runs/RUN") if p)
    return (
        f"to keep its results, on {conf.name} (RUN is the run's name; its OUTPUTS file names the "
        f"folder, usually out): cd {conf.root}/runs/RUN && rclone copy out "
        f"'{conf.rclone_remote}:{dest}' && rclone check out '{conf.rclone_remote}:{dest}' "
        '--one-way && mkdir -p drive && echo \'{"parts": [], "filed": "by hand"}\' > '
        "drive/RECEIPT.json"
    )
