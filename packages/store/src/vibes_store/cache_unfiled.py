"""`file --unfiled`: file what programs wrote into the cache folder (docs/cache.md): whole new
folders as one unit, and single new files into folders Drive already has. Never replaces."""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass, field

from vibes_store.cache_base import FILING, PACK_INDEX, Cache, CacheError, Files, ancestors, join
from vibes_store.cache_evict import Loose, scan
from vibes_store.cache_fetch import pack_over, read_record
from vibes_store.cache_file import file_unit, record_filed, upload
from vibes_store.drive import _md5
from vibes_store.errors import StoreError

IDLE_S = 12 * 60 * 60


@dataclass
class Filing:
    filed: list[tuple[str, int, int]] = field(default_factory=list)  # (key, files, bytes)
    changed: list[tuple[str, int]] = field(default_factory=list)  # (key, bytes), kept local
    excluded: list[tuple[str, int]] = field(default_factory=list)
    waiting: list[tuple[str, int]] = field(default_factory=list)  # written lately, or open
    failed: list[tuple[str, str]] = field(default_factory=list)  # (key, why)


@dataclass
class Job:
    folder: str
    names: list[str] | None  # None: the whole folder, new; else these files in it


def file_unfiled(cache: Cache, *, idle_s: float = IDLE_S, dry_run: bool = False) -> Filing:
    with cache.locked():
        found = scan(cache, cache.load())
        opened = cache.opened()
    if not opened:
        raise CacheError("cannot list the open files: nothing filed")
    out = Filing(changed=sorted(found.changed.items()), excluded=sorted(found.excluded.items()))
    for job in _plan(cache, found.unfiled, found.tracked, out):
        ready = _finished(cache, job, found.unfiled, opened, idle_s, out)
        if not ready:
            continue
        try:
            with cache.locked():
                if job.names is None:
                    _whole(cache, job.folder, ready, dry_run, out)
                else:
                    _files(cache, job.folder, ready, dry_run, out)
        except (StoreError, OSError) as error:
            out.failed.append((job.folder, str(error)))
    return out


def _plan(cache: Cache, unfiled: dict[str, Loose], tracked: set[str], out: Filing) -> Iterator[Job]:
    """The units: the highest folder at depth 2 or more that holds nothing tracked and is not on
    Drive; elsewhere the new files, folder by folder."""
    folders: dict[str, set[str]] = {}
    files: dict[str, list[str]] = {}
    for key in unfiled:
        parent, _, name = key.rpartition("/")
        files.setdefault(parent, []).append(name)
        child = parent
        while child:
            folders.setdefault(child.rpartition("/")[0], set()).add(child)
            child = child.rpartition("/")[0]
    held = {a for key in tracked for a in (key, *ancestors(key))}

    def visit(folder: str) -> Iterator[Job]:
        if "/" in folder and folder not in held:
            try:
                there = cache.stat(folder)
                new = there is None and pack_over(cache, folder) is None
                half = bool(there and there.get("IsDir") and cache.stat(f"{folder}/{FILING}"))
            except (StoreError, OSError) as error:
                out.failed.append((folder, str(error)))
                return
            if new or half:
                yield Job(folder, None)
                return
        for sub in sorted(folders.get(folder, ())):
            yield from visit(sub)
        if folder in files:
            yield Job(folder, sorted(files[folder]))

    yield from visit("")


def _finished(
    cache: Cache,
    job: Job,
    unfiled: dict[str, Loose],
    opened: str,
    idle_s: float,
    out: Filing,
) -> dict[str, Loose]:
    """The job's files that may go now; a whole folder goes all or nothing."""
    if job.names is None:
        mine = {k: v for k, v in unfiled.items() if k.startswith(f"{job.folder}/")}
    else:
        mine = {join(job.folder, n): unfiled[join(job.folder, n)] for n in job.names}
    base = str(cache.dir.resolve())
    busy = {
        k for k, v in mine.items() if cache.now() - v.mtime < idle_s or f"n{base}/{k}\n" in opened
    }
    if job.names is None and f"n{base}/{job.folder}/" in opened:
        busy = set(mine)
    if job.names is None and busy:
        busy = set(mine)
    out.waiting += [(k, mine[k].bytes) for k in sorted(busy)]
    return {k: v for k, v in mine.items() if k not in busy}


def _whole(cache: Cache, folder: str, mine: dict[str, Loose], dry_run: bool, out: Filing) -> None:
    source = cache.local(folder)
    if dry_run:
        out.filed.append((folder, len(mine), sum(v.bytes for v in mine.values())))
        return
    used = max(v.mtime for v in mine.values())
    files = file_unit(cache, folder, source, used=used)
    out.filed.append((folder, len(files), sum(s for s, _ in files.values())))


def _on_drive(cache: Cache, folder: str) -> dict[str, str]:
    """What Drive holds directly in `folder`: name -> md5 ("" for a folder or a Google Doc)."""
    over = pack_over(cache, folder) if folder else None
    if folder and (over or cache.stat(f"{folder}/{PACK_INDEX}")):
        base = over or folder
        _, record = read_record(cache, base)
        inside = folder[len(base) + 1 :] if folder != base else ""
        found: dict[str, str] = {}
        for rel, (_, md5) in record.files.items():
            if inside and not rel.startswith(f"{inside}/"):
                continue
            name, _, deeper = rel[len(inside) :].lstrip("/").partition("/")
            found[name] = "" if deeper else md5
        return found
    if folder and cache.stat(folder) is None:
        return {}
    found = {}
    for entry in cache.drive.ls(cache.on_drive(folder), hashes=True):
        if entry.path in found:
            where = cache.spec_of(folder)
            raise CacheError(f"two entries named {entry.path} in {where}: fix on Drive")
        found[entry.path] = "" if entry.is_dir else entry.md5 or ""
    return found


def _files(cache: Cache, folder: str, mine: dict[str, Loose], dry_run: bool, out: Filing) -> None:
    there = _on_drive(cache, folder)
    source = cache.local(folder) if folder else cache.dir
    same: Files = {}
    new: Files = {}
    differs: dict[str, Loose] = {}
    for key, loose in mine.items():
        name = key.rpartition("/")[2]
        path = cache.local(key)
        md5 = _md5(path)
        if name not in there:
            new[name] = (path.stat().st_size, md5)
        elif there[name] == md5:
            same[name] = (path.stat().st_size, md5)
        else:
            differs[key] = loose
    out.changed += [(k, v.bytes) for k, v in sorted(differs.items())]
    done = {**same, **new}
    if not dry_run:
        if new:
            upload(cache, folder, source, sorted(new))
            after = _on_drive(cache, folder)
            if bad := [n for n, (_, md5) in new.items() if after.get(n) != md5]:
                raise CacheError(f"{', '.join(bad[:5])} do not match after the upload")
        if differs:
            state = cache.load()
            state["differs"].update({k: [v.bytes, v.mtime_ns] for k, v in differs.items()})
            cache.save(state)
        if done:
            used = max(mine[join(folder, n)].mtime for n in done)
            more = bool(set(there) - {p.name for p in source.iterdir()})
            record_filed(cache, folder, source, done, whole=False, mark=more, used=used)
    if done:
        out.filed.append((folder, len(done), sum(s for s, _ in done.values())))
