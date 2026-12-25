"""The fetch cache (docs/cache.md): the record of `.archive/<path>` is on Google Drive, and this
brings it into a budgeted folder on request. No download happens unless something asks.

`python -m vibes_store.cache fetch|missing|file|status|evict`. Stdlib only; needs rclone."""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from vibes_store.cache_base import GIB, Cache, CacheError
from vibes_store.cache_evict import Evicted, Status, evict, status
from vibes_store.cache_fetch import fetch
from vibes_store.cache_fetch import missing as _missing
from vibes_store.cache_file import file
from vibes_store.errors import StoreError
from vibes_store.homes import Homes, HomesError

__all__ = [
    "Cache",
    "CacheError",
    "Evicted",
    "Status",
    "evict",
    "fetch",
    "file",
    "missing",
    "require",
    "status",
]


def missing(path: str | Path, *, repo: Path | None = None) -> str | None:
    """For a repo's path helpers: None when `path` is here, or when the repo declares no cache;
    else one line saying what is missing and the command that brings it. Never downloads."""
    try:
        if Homes.load(repo).cache is None:
            return None
        return _missing(Cache(repo), path)
    except (HomesError, CacheError):
        return None  # no declaration, or not an `.archive` or `.local` path: nothing to fetch


def require(path: str | Path, *, repo: Path | None = None) -> Path:
    """`path`, or `FileNotFoundError` with the `missing` line: for a reader about to open it."""
    if line := missing(path, repo=repo):
        raise FileNotFoundError(line)
    return Path(path)


def _size(n: int) -> str:
    return f"{n / GIB:.2f} GiB" if n >= GIB // 10 else f"{n / 2**20:.1f} MiB"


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
        command.add_argument("paths", nargs="+")
        if name == "file":
            command.add_argument("--pack", action=argparse.BooleanOptionalAction)
    commands.add_parser("status", help="what is here, its size and last use")
    trim = commands.add_parser("evict", help="trim to the budget")
    trim.add_argument("--dry-run", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    try:
        if args.command == "missing":
            lines = [line for p in args.paths if (line := missing(p, repo=args.repo))]
            for line in lines:
                print(line)
            return 1 if lines else 0
        cache = Cache(args.repo)
        if args.command == "fetch":
            for path in args.paths:
                print(f"here: {fetch(cache, path)}")
            now = status(cache)
            if now.bytes > now.budget:
                print(f"the cache is over its budget ({_size(now.bytes)}): run `evict`")
        elif args.command == "file":
            for path in args.paths:
                print(f"filed: {file(cache, path, packed=args.pack)}")
        elif args.command == "status":
            _print_status(cache, status(cache))
        else:
            return _print_evicted(cache, evict(cache, dry_run=args.dry_run), args.dry_run)
    except (StoreError, HomesError, OSError) as error:
        print(error, file=sys.stderr)
        return 1
    return 0


def _print_status(cache: Cache, now: Status) -> None:
    for item in now.items:
        day = time.strftime("%Y-%m-%d %H:%M", time.localtime(item.used))
        print(f"{_size(item.bytes):>11}  {day}  {cache.shown(item.key)}")
    if now.only_here:
        print(f"{now.only_here} file(s), {_size(now.only_here_bytes)}, not fetched or filed")
    print(f"cache: {_size(now.bytes)} of {_size(now.budget)}")


def _print_evicted(cache: Cache, out: Evicted, dry_run: bool) -> int:
    verb = "would remove" if dry_run else "removed"
    for item in out.removed:
        print(f"{verb} {cache.shown(item.key)} ({_size(item.bytes)})")
    for key, why in out.kept:
        print(f"kept {cache.shown(key)}: {why}")
    print(f"cache: {_size(out.bytes)} of {_size(out.budget)}")
    return 1 if out.bytes > out.budget else 0


if __name__ == "__main__":
    raise SystemExit(main())
