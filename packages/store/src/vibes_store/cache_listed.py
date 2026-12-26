"""One listing of the repo's Drive folder, asked in place of Drive (docs/cache.md).

`evict` proves thousands of units against Drive, and each question to Drive is seconds; the whole
listing is under a minute. What changed on Drive after the listing was made shows here as absent
or different, and `evict` keeps such a file, so an old answer never removes anything."""

from __future__ import annotations

from bisect import bisect_left
from typing import Any

from vibes_store.cache_base import Cache, CacheError, Files

LISTED_S = 10 * 60  # list again after this long


class Listed:
    """Answers `stat`, `listing` and `read` as `Cache` does, for `read_record`."""

    def __init__(self, cache: Cache) -> None:
        self.cache = cache
        self.made = cache.now()
        self.files: Files = {}
        self.twice: set[str] = set()
        self._read: dict[str, bytes] = {}
        for e in cache.drive.ls("", recursive=True, files_only=True, hashes=True, fast=True):
            if e.path in self.files:
                self.twice.add(e.path)
            self.files[e.path] = (e.size, e.md5 or "")
        if not self.files:
            raise CacheError(f"{cache.drive.root} lists as empty")
        self.paths = sorted(self.files)

    def old(self) -> bool:
        return self.cache.now() - self.made > LISTED_S

    def spec_of(self, key: str) -> str:
        return self.cache.spec_of(key)

    def _under(self, there: str) -> list[str]:
        """The paths inside the folder `there`: neighbours in the sorted list."""
        start = end = bisect_left(self.paths, f"{there}/")
        while end < len(self.paths) and self.paths[end].startswith(f"{there}/"):
            end += 1
        return self.paths[start:end]

    def _once(self, paths: list[str], key: str) -> None:
        if both := self.twice.intersection(paths):
            raise CacheError(f"two files named {min(both)} in {self.spec_of(key)}: fix on Drive")

    def stat(self, key: str) -> dict[str, Any] | None:
        there = self.cache.on_drive(key)
        if there in self.files:
            self._once([there], key)
            size, md5 = self.files[there]
            return {"IsDir": False, "Size": size, "Hashes": {"md5": md5}}
        start = bisect_left(self.paths, f"{there}/")
        inside = start < len(self.paths) and self.paths[start].startswith(f"{there}/")
        return {"IsDir": True} if inside else None

    def listing(self, key: str) -> Files:
        there = self.cache.on_drive(key)
        paths = self._under(there)
        self._once(paths, key)
        return {p[len(there) + 1 :]: self.files[p] for p in paths if self.files[p][1]}

    def read(self, key: str) -> bytes:
        """A small file's bytes (a pack's index), read from Drive once."""
        if key not in self._read:
            self._read[key] = self.cache.read(key)
        return self._read[key]
