"""The fetch cache (docs/cache.md): the record of `.archive/<path>` is on Google Drive, and this
brings it into a budgeted folder on request. No download happens unless something asks.

`python -m vibes_store.cache fetch|missing|file|status|evict`. Stdlib only; needs rclone."""

from __future__ import annotations

import argparse
import shlex
import sys
import time
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from vibes_store.cache_base import GIB, Cache, CacheError
from vibes_store.cache_drop import drop
from vibes_store.cache_evict import Evicted, Status, evict, hold, status
from vibes_store.cache_fetch import fetch, together
from vibes_store.cache_fetch import missing as _missing
from vibes_store.cache_file import file
from vibes_store.cache_index import refresh
from vibes_store.cache_unfiled import IDLE_S, Filing, file_unfiled
from vibes_store.errors import StoreError
from vibes_store.homes import Homes, HomesError

__all__ = [
    "Cache",
    "CacheError",
    "drop",
    "Evicted",
    "Filing",
    "Status",
    "evict",
    "fetch",
    "file",
    "file_unfiled",
    "missing",
    "missing_of",
    "held",
    "hold",
    "refresh",
    "require",
    "status",
]


FILE_AT_ONCE = 4  # folders filed side by side; Drive takes only a few new files a second


def missing(path: str | Path, *, repo: Path | None = None) -> str | None:
    """For a repo's path helpers: None when `path` is here, or when the repo declares no cache;
    else one line saying what is missing and the command that brings it. Never downloads."""
    try:
        if Homes.load(repo).cache is None:
            return None
        return _missing(Cache(repo), path)
    except (HomesError, CacheError):
        return None  # no declaration, or not an `.archive` or `.local` path: nothing to fetch


def held(repo: Path) -> Status | None:
    """What the repo's cache holds, for a report; None without one, or when it cannot be read."""
    try:
        return None if Homes.load(repo).cache is None else status(Cache(repo))
    except (StoreError, HomesError, OSError):
        return None


def missing_of(paths: Iterable[str | Path], *, repo: Path | None = None) -> str | None:
    """None when all of `paths` are here; else one line with the one command that brings those
    that are not: a reader of many parts of a folder asks for them together, never one by one."""
    lines = [line for p in paths if (line := missing(p, repo=repo))]
    if len(lines) < 2:
        return lines[0] if lines else None
    names = [line.split(" is not on this machine", 1)[0] for line in lines]
    return (
        f"{len(names)} paths are not on this machine (their record is on Google Drive): run "
        f"`uv run python -m vibes_store.cache fetch {shlex.join(names)}`"
    )


def require(path: str | Path, *, repo: Path | None = None) -> Path:
    """`path`, or `FileNotFoundError` with the `missing` line: for a reader about to open it."""
    if line := missing(path, repo=repo):
        raise FileNotFoundError(line)
    return Path(path)


def _size(n: int) -> str:
    return f"{n / GIB:.2f} GiB" if n >= GIB // 10 else f"{n / 2**20:.1f} MiB"


def _seconds(text: str) -> float:
    units = {"m": 60, "h": 3600, "d": 86400}
    if text[-1:] not in units or not text[:-1].isdigit():
        raise argparse.ArgumentTypeError(f"{text!r}: a number with m, h or d, as 12h")
    return int(text[:-1]) * units[text[-1]]


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="python -m vibes_store.cache")
    parser.add_argument("--repo", type=Path, help="default: the one holding storage/homes.json")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, text in (
        ("fetch", "bring files or folders from Drive"),
        ("missing", "say what is not here (exit 1), downloading nothing"),
        ("file", "copy finished files or folders to Drive and check them"),
    ):
        command = commands.add_parser(name, help=text)
        command.add_argument("paths", nargs="*")
        if name != "file":
            command.add_argument("--list", metavar="FILE", help="more paths, one a line")
        if name == "fetch":
            command.add_argument("--until", metavar="YYYY-MM-DD", help="evict keeps it till then")
        if name == "file":
            command.add_argument("--pack", action=argparse.BooleanOptionalAction)
            command.add_argument("--unfiled", action="store_true", help="all that is only here")
            command.add_argument("--idle", type=_seconds, help="default 12h: not written since")
            command.add_argument("--dry-run", action="store_true", help="with --unfiled")
    commands.add_parser("refresh", help="list what Drive holds, for `missing`")
    commands.add_parser("status", help="what is here, its size and last use")
    trim = commands.add_parser("evict", help="trim to the budget, or remove what you are done with")
    trim.add_argument("paths", nargs="*", help="remove these now, also when used lately")
    trim.add_argument("--list", metavar="FILE", help="more paths, one a line")
    trim.add_argument("--held", action="store_true", help="also those held by `fetch --until`")
    trim.add_argument("--dry-run", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _parser()
    args = parser.parse_args(argv)
    if args.command == "file":
        if args.unfiled == bool(args.paths):
            parser.error("file takes paths, or --unfiled")
        if not args.unfiled and (args.dry_run or args.idle is not None):
            parser.error("--dry-run and --idle go with --unfiled")
    if getattr(args, "list", None):
        lines = Path(args.list).read_text().splitlines()
        args.paths += [line.strip() for line in lines if line.strip()]
    if args.command in ("fetch", "missing") and not args.paths:
        parser.error(f"{args.command} takes paths")
    try:
        if args.command == "missing":
            lines = [line for p in args.paths if (line := missing(p, repo=args.repo))]
            for line in lines:
                print(line)
            return 1 if lines else 0
        cache = Cache(args.repo)
        if args.command == "fetch":
            asked = together(cache, args.paths)
            for path in args.paths:
                print(f"here: {fetch(cache, path, asked=asked)}")
                if args.until:
                    hold(cache, path, args.until)
            now = status(cache)
            if now.bytes > now.budget:
                print(f"the cache is over its budget ({_size(now.bytes)}): run `evict`")
        elif args.command == "file" and args.unfiled:
            idle = IDLE_S if args.idle is None else args.idle
            done = file_unfiled(cache, idle_s=idle, dry_run=args.dry_run)
            if not args.dry_run:
                refresh(cache)
            return _print_filing(cache, done, args.dry_run)
        elif args.command == "file":
            return _file_all(cache, args.paths, args.pack)
        elif args.command == "refresh":
            print(f"Drive holds {refresh(cache)} file(s) and packs: `missing` knows them now")
        elif args.command == "status":
            _print_status(cache, status(cache))
        elif args.paths:
            done = drop(cache, args.paths, held=args.held, dry_run=args.dry_run)
            return _print_dropped(cache, done, args.dry_run)
        else:
            return _print_evicted(cache, evict(cache, dry_run=args.dry_run), args.dry_run)
    except (StoreError, HomesError, OSError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


def _file_all(cache: Cache, paths: list[str], packed: bool | None) -> int:
    """File each path, a few at once: most of the time goes to waiting for Drive. One that fails
    is a line on stderr and does not stop the others."""

    def one(path: str) -> str | Exception:
        try:
            return file(cache, path, packed=packed)
        except (StoreError, OSError) as error:
            return error

    failed = False
    with ThreadPoolExecutor(FILE_AT_ONCE) as pool:
        for path, done in zip(paths, pool.map(one, paths), strict=True):
            if isinstance(done, Exception):
                failed = True
                print(f"failed: {path}: {done}", file=sys.stderr)
            else:
                print(f"filed: {done}")
    return 1 if failed else 0


def _print_status(cache: Cache, now: Status) -> None:
    for item in now.items:
        day = time.strftime("%Y-%m-%d %H:%M", time.localtime(item.used))
        held = f"  (held until {item.until})" if item.until else ""
        print(f"{_size(item.bytes):>11}  {day}  {cache.shown(item.key)}{held}")
    print(f"unfiled: {_size(now.only_here_bytes)} in {now.only_here} file(s)")
    print(f"changed since it was filed: {_size(now.changed_bytes)} in {now.changed} file(s)")
    if now.excluded:
        print(f"never for Drive: {_size(now.excluded_bytes)} in {now.excluded} file(s)")
    print(f"cache: {_size(now.bytes)} of {_size(now.budget)}")


def _print_filing(cache: Cache, out: Filing, dry_run: bool) -> int:
    for key, files, size in out.filed:
        verb = "would file" if dry_run else "filed"
        print(f"{verb} {cache.shown(key)} ({files} file(s), {_size(size)})")
    for title, rows in (
        ("changed since it was filed, kept local", out.changed),
        ("left out, never for Drive", out.excluded),
        ("waiting, written lately or open", out.waiting),
    ):
        if rows:
            names = ", ".join(cache.shown(k) for k, _ in rows[:5])
            more = f" (+{len(rows) - 5} more)" if len(rows) > 5 else ""
            total = _size(sum(n for _, n in rows))
            print(f"{title}: {len(rows)} file(s), {total}: {names}{more}")
    for key, why in out.failed:
        print(f"failed {cache.shown(key)}: {' '.join(why.split())}")
    total = _size(sum(n for _, _, n in out.filed))
    print(f"unfiled: {'would file' if dry_run else 'filed'} {total}; {len(out.failed)} failure(s)")
    return 1 if out.failed else 0


def _print_dropped(cache: Cache, out: Evicted, dry_run: bool) -> int:
    _print_moves(cache, out, dry_run)
    total = _size(sum(i.bytes for i in out.removed))
    print(f"{'would free' if dry_run else 'freed'}: {total}, {len(out.kept)} path(s) kept")
    return 1 if out.kept else 0


def _print_moves(cache: Cache, out: Evicted, dry_run: bool) -> None:
    verb = "would remove" if dry_run else "removed"
    for item in out.removed:
        print(f"{verb} {cache.shown(item.key)} ({_size(item.bytes)})")
    for key, why in out.kept:
        print(f"kept {cache.shown(key)}: {why}")


def _print_evicted(cache: Cache, out: Evicted, dry_run: bool) -> int:
    _print_moves(cache, out, dry_run)
    print(f"cache: {_size(out.bytes)} of {_size(out.budget)}")
    return 1 if out.bytes > out.budget else 0


if __name__ == "__main__":
    raise SystemExit(main())
