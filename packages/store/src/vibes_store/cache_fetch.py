"""`fetch`: one file or folder from the Drive record into the cache (docs/cache.md), and
`missing`, the line a reader prints when a path is not here."""

from __future__ import annotations

import fcntl
import json
import os
import shlex
import shutil
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path
from typing import Any

from vibes_store.cache_base import (
    ARCHIVE,
    FILING,
    GIB,
    LOCAL,
    PACK_INDEX,
    RECORD_META,
    Cache,
    CacheError,
    Files,
    ancestors,
    at,
    join,
    within,
)
from vibes_store.cache_index import lacks
from vibes_store.cache_listed import Listed
from vibes_store.cache_pack import drop_kept, keep, kept, read_index, unpack
from vibes_store.drive import _md5


@dataclass
class Record:
    """What Drive holds for a unit: the files a reader should see, and where they come from."""

    is_dir: bool
    files: Files = field(default_factory=dict)
    loose: set[str] = field(default_factory=set)  # those stored as themselves
    packs: dict[str, tuple[str, str, int, Files]] = field(default_factory=dict)  # by folder
    meta: bool = False  # it has an asset.json at its top
    folder: str = ""  # the packed folder above, when this is only the part of it ...
    inside: str = ""  # ... under this path


@dataclass
class Want:
    """A unit to bring: `need` are its files to download, `own` those that stay as they are."""

    unit: str
    record: Record
    need: list[str]
    own: set[str]


def part(record: Record, folder: str, key: str) -> Record:
    """What the record of the packed `folder` says of `key`, a path in it."""
    inside = key[len(folder) + 1 :]

    def under(rels: Any) -> dict[str, str]:
        return {rel: rel[len(inside) + 1 :] for rel in rels if within(rel, inside)}

    files = {short: record.files[rel] for rel, short in under(record.files).items()}
    if not files:
        raise CacheError(f"{folder} on Drive holds no {inside}")
    loose = set(under(record.loose).values())
    return replace(
        record, is_dir="" not in files, files=files, loose=loose, meta=False,
        folder=folder, inside=inside,
    )  # fmt: skip


def covering(state: dict[str, Any], key: str) -> str | None:
    return next((k for k in [key, *ancestors(key)] if k in state["entries"]), None)


def missing(cache: Cache, path: str | Path) -> str | None:
    """None when `path` is here whole; else one line: what is missing and the command for it.
    Reads no network. A path that is here through a fetch is marked as used."""
    key = cache.key(path)
    seen, state = cache.seen(key), cache.load()
    unit = covering(state, key)
    partial = (
        key in state["partial"] and unit is None and seen.resolve() == cache.local(key).resolve()
    )
    if unit is None and not partial and seen.is_dir():  # made here, or fetched before the cache
        partial = seen.resolve() == cache.local(key).resolve() and lacks(
            cache, key, state["entries"]
        )
    if seen.exists() and not partial:
        if unit is not None:
            _touch(cache, unit)
        return None
    shown = cache.shown(key)
    return (
        f"{shown} is not on this machine (its record is on Google Drive): run "
        f"`uv run python -m vibes_store.cache fetch {shlex.quote(shown)}`"
    )


def _touch(cache: Cache, unit: str) -> None:
    """Record a use; skipped at a moment when another command changes the state."""
    with (cache.state_dir / "lock").open("a") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        state = cache.load()
        if unit in state["entries"]:
            state["entries"][unit]["used"] = cache.now()
            cache.save(state)


def pack_over(cache: Cache | Listed, key: str) -> str | None:
    """The outermost folder above `key` whose pack holds `key` or files under it."""
    for folder in reversed(ancestors(key)):
        if cache.stat(f"{folder}/{PACK_INDEX}") is None:
            continue
        files = read_index(cache.read(f"{folder}/{PACK_INDEX}"))[3]
        if any(within(rel, key[len(folder) + 1 :]) for rel in files):
            return folder
    return None


def read_record(cache: Cache | Listed, unit: str) -> tuple[str, Record]:
    """The record holding `unit`: itself, or the packed folder it is inside. Asked of Drive, or of
    one listing of it."""
    found: dict[str, Any] | None = cache.stat(unit)
    # A folder that exists beside a pack holding some of it has only the later additions.
    if (found is None or found.get("IsDir")) and (over := pack_over(cache, unit)):
        unit, found = over, dict[str, Any](IsDir=True)
    if found is None:
        packed = next((a for a in ancestors(unit) if cache.stat(f"{a}/{PACK_INDEX}")), None)
        if packed is None:
            raise CacheError(f"nothing at {cache.spec_of(unit)}: it was never filed")
        unit, found = packed, dict[str, Any](IsDir=True)
    if not found.get("IsDir"):
        md5 = (found.get("Hashes") or {}).get("md5")
        if not md5:
            raise CacheError(f"{cache.spec_of(unit)} has no md5: not a data file")
        return unit, Record(False, {"": (int(found["Size"]), md5)}, {""})
    listed = cache.listing(unit)
    if any(rel.rsplit("/", 1)[-1] == FILING for rel in listed):
        raise CacheError(
            f"{cache.spec_of(unit)} was not finished being filed: run `file` on it again"
        )
    record = Record(True, meta=RECORD_META in listed)
    for index in [r for r in listed if r.rsplit("/", 1)[-1] == PACK_INDEX]:
        folder = index.removesuffix(PACK_INDEX).rstrip("/")
        name, md5, size, files = read_index(cache.read(f"{unit}/{index}"))
        record.packs[folder] = (name, md5, size, files)
        record.files.update({join(folder, rel): value for rel, value in files.items()})
    for rel, value in listed.items():
        if not rel.rsplit("/", 1)[-1].startswith("_pack") and rel != RECORD_META:
            record.files[rel] = value
            record.loose.add(rel)
    return unit, record


def fetch(cache: Cache, path: str | Path, *, asked: dict[str, Record] | None = None) -> Path:
    """Bring `path` (a file or folder) from Drive; the path a reader opens. Checked by md5, safe
    to interrupt and to run twice. A local file that was changed is never overwritten. `asked`
    is what `together` read for several paths."""
    key = cache.key(path)
    drop_kept(cache)
    while (unit := _fetch_unit(cache, key, {} if asked is None else asked)) is None:
        pass
    if unit != key and not cache.local(key).exists():
        raise CacheError(f"{cache.spec_of(unit)} holds no {key[len(unit) + 1 :]}")
    if not within(key, LOCAL) and (cache.repo / ARCHIVE).resolve() != cache.dir.resolve():
        cache.say(f"note: .archive does not point at {cache.spec.dir} yet, so readers miss this")
    return cache.seen(key)


def _to_bring(cache: Cache, target: str, asked: dict[str, Record]) -> tuple[str, Record]:
    """What a fetch of `target` brings: that path alone, also when Drive has it in the pack of a
    folder above. Under `.local/` it is the whole packed folder, as nothing says there that a
    folder is only partly here."""
    folder = next((a for a in ancestors(target) if a in asked), None)
    if folder is None:
        folder, record = read_record(cache, target)
        if folder == target or within(target, LOCAL):
            return folder, record
        asked[folder] = record
    return target, part(asked[folder], folder, target)


def together(cache: Cache, paths: Sequence[str | Path]) -> dict[str, Record]:
    """Bring those of `paths` that are parts of one packed folder in one pass over its pack; the
    records that were read, for the `fetch` of each path that follows and that says what fails."""
    asked: dict[str, Record] = {}
    parts: dict[str, dict[str, Record]] = {}
    drop_kept(cache)
    state = cache.load()
    for key in dict.fromkeys(cache.key(p) for p in paths):
        try:
            unit, record = _to_bring(cache, covering(state, key) or key, asked)
        except CacheError:
            continue
        if record.inside:
            parts.setdefault(record.folder, {})[unit] = record
    for folder, some in parts.items():
        with cache.unit(folder):
            state, wants = cache.load(), []
            for unit, record in some.items():
                if covering(state, unit) not in (None, unit) or some.keys() & set(ancestors(unit)):
                    continue  # it came with a folder above it, or is about to
                known = state["entries"].get(unit, {}).get("files", {})
                need, own = _needed(cache, unit, record, known, asked="")
                wants.append(Want(unit, record, need, own))
            if any(w.need for w in wants):
                _download(cache, [w for w in wants if w.need])
            for want in wants:
                _record_entry(cache, want)
    return asked


def _fetch_unit(cache: Cache, key: str, asked: dict[str, Record]) -> str | None:
    """Fetch the unit that holds `key`; None when it became another one while this waited."""
    before = covering(cache.load(), key)
    unit, record = _to_bring(cache, before or key, asked)
    with cache.unit(unit) as waited:
        state = cache.load()
        if waited or covering(state, key) != before:  # another command changed what is here
            again, record = _to_bring(cache, covering(state, key) or key, asked)
            if again != unit:
                return None
        known = state["entries"].get(unit, {}).get("files", {})
        need, own = _needed(cache, unit, record, known, asked=key[len(unit) + 1 :])
        want = Want(unit, record, need, own)
        if need:
            _download(cache, [want])
        _record_entry(cache, want)
    return unit


def _needed(
    cache: Cache, unit: str, record: Record, known: dict[str, Any], asked: str
) -> tuple[list[str], set[str]]:
    """The files to download, and those that differ here and stay as they are. A changed file
    stops the fetch only when it is in `asked` (the path in the unit that was asked for; "" is
    the unit itself). An asset.json is about its folder: filing writes Drive's own."""
    need, changed, own = [], [], set[str]()
    for rel, (_, md5) in record.files.items():
        path = at(cache.local(unit), rel)
        if not path.exists():
            need.append(rel)
            continue
        size, was, mtime = known.get(rel, (None, None, None))
        stat = path.stat()
        untouched = (size, mtime) == (stat.st_size, stat.st_mtime_ns)
        if (untouched and was == md5) or _md5(path) == md5:
            continue
        if untouched:  # Drive has a newer one
            need.append(rel)
        elif rel.rsplit("/", 1)[-1] == RECORD_META:
            own.add(rel)
        else:
            changed.append(rel)
    stop = [r for r in changed if not asked or within(r, asked)]
    names = ", ".join(str(at(cache.local(unit), r)) for r in (stop or changed)[:5])
    if stop:
        raise CacheError(
            f"{len(stop)} local file(s) differ from Drive and are left alone: {names}. "
            "Move them away, or file them at a new path"
        )
    if changed:
        cache.say(f"note: {len(changed)} local file(s) differ from Drive and stay: {names}")
    return need, own | set(changed)


def _download(cache: Cache, wants: list[Want]) -> None:
    """Bring what each of `wants` needs: one unit, or several parts of one packed folder."""
    packs = _packs(wants)
    kept_here = {md5: at_ for (_, md5, *_), _ in packs.values() if (at_ := kept(cache, md5))}
    coming = sum(p[2] for p, _ in packs.values() if p[1] not in kept_here)
    bytes_needed = sum(w.record.files[r][0] for w in wants for r in w.need) + coming
    first = wants[0]
    home = first.record.folder or first.unit
    with cache.scratch() as tmp:
        free = shutil.disk_usage(tmp).free - cache.reserve(tmp, bytes_needed)
        if free - bytes_needed < cache.spec.keep_free_gib * GIB:
            raise CacheError(
                f"{cache.shown(home)} needs {bytes_needed / GIB:.1f} GiB and {free / GIB:.1f} GiB "
                f"is free; {cache.spec.keep_free_gib:g} GiB stays free. Run `evict` or free space"
            )
        got = [tmp / f"unit-{i}" for i in range(len(wants))]
        for want, into in zip(wants, got, strict=True):
            loose = sorted(want.record.loose.intersection(want.need))
            if loose and not want.record.is_dir:
                cache.rclone("copyto", cache.spec_of(want.unit), str(into))
            elif loose:
                names = tmp / "names"
                names.write_text("".join(f"{r}\n" for r in loose))
                spec = cache.spec_of(want.unit)
                cache.rclone("copy", "--files-from-raw", str(names), spec, str(into))
        for folder, ((name, md5, _, files), inside) in packs.items():
            if (archive := kept_here.get(md5)) is None:
                archive = tmp / name
                cache.rclone("copyto", cache.spec_of(f"{home}/{join(folder, name)}"), str(archive))
                if _md5(archive) != md5:
                    raise CacheError(f"{name} did not arrive whole: run the fetch again")
                if first.record.inside:  # a reader of one part often asks for the next one
                    archive = keep(cache, archive, md5)
            some = [_only(wants[i].record, folder) for i in {i for i, _ in inside.values()}]
            if "" in some:  # a whole unit: its missing files, when it has the others
                some = list(inside) if len(inside) < len(files) else []
            unpack(archive, tmp / "open", {r: files[r] for r in inside}, cache.tar, only=some)
            for rel, (i, short) in inside.items():
                target = at(got[i], short)
                target.parent.mkdir(parents=True, exist_ok=True)
                os.replace(tmp / "open" / rel, target)
        for want, into in zip(wants, got, strict=True):
            for rel in want.need:
                there = at(into, rel)
                if not there.is_file() or _md5(there) != want.record.files[rel][1]:
                    raise CacheError(f"{rel or want.unit} did not arrive whole: fetch it again")
            _commit(cache, want.unit, into, want.need)


def _packs(wants: list[Want]) -> dict[str, tuple[Any, dict[str, tuple[int, str]]]]:
    """The packs `wants` need, by folder: each with the files to take from it, and for each of
    those the want it is for and its path there."""
    out = {}
    needs = [set(w.need) - w.record.loose for w in wants]
    for folder, pack in wants[0].record.packs.items():
        inside = {
            rel: (i, short)
            for i, want in enumerate(wants)
            for rel in pack[3]
            if (short := _short(want.record, join(folder, rel))) in needs[i]
        }
        if inside:
            out[folder] = (pack, inside)
    return out


def _only(record: Record, folder: str) -> str:
    """The path to take from the pack at `folder`; "" for all of it."""
    if not record.inside or not within(record.inside, folder or record.inside):
        return ""
    return record.inside[len(folder) :].lstrip("/")


def _short(record: Record, rel: str) -> str | None:
    """A path in the packed folder as `record` names it; None when it is not in this part."""
    if not record.inside:
        return rel
    return rel[len(record.inside) + 1 :] if within(rel, record.inside) else None


def _commit(cache: Cache, unit: str, got: Path, need: list[str]) -> None:
    """Put the checked files in place. A new folder appears whole, by one rename; a merge into
    one that exists is marked not whole until it ends."""
    dest = cache.local(unit)
    above = [] if within(unit, LOCAL) else ancestors(unit)
    with cache.state() as state:  # held over the moves: `evict` drops empty folders
        stubs = [a for a in above if not cache.local(a).exists()]
        merge = dest.is_dir()
        state["partial"] = sorted({*state["partial"], *stubs, *([unit] if merge else [])})
        cache.save(state)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if merge:
            for rel in need:
                at(dest, rel).parent.mkdir(parents=True, exist_ok=True)
                os.replace(at(got, rel), at(dest, rel))
        else:
            os.replace(got, dest)


def _record_entry(cache: Cache, want: Want) -> None:
    """Enter the unit's files, except its `own`: those are not what Drive has."""
    unit, record, own = want.unit, want.record, want.own
    files = {}
    for rel, (_, md5) in record.files.items():
        if rel in own:
            continue
        stat = at(cache.local(unit), rel).stat()
        files[rel] = [stat.st_size, md5, stat.st_mtime_ns]
    meta = cache.local(unit) / RECORD_META
    if record.is_dir and not meta.exists():
        if within(unit, LOCAL):
            body = {
                "designation": "cache",
                "record": f"gdrive:{cache.spec.drive.split(':', 1)[1]}/{unit}",
                "rebuild": f"uv run python -m vibes_store.cache fetch {shlex.quote(unit)}",
            }
            meta.write_text(json.dumps(body, indent=2) + "\n")
        elif record.meta:
            cache.rclone("copyto", cache.spec_of(f"{unit}/{RECORD_META}"), str(meta))
    with cache.state() as state:
        packs = {} if record.inside else {f: [p[0], p[1]] for f, p in record.packs.items()}
        enter(cache, state, unit, files, packs)


def enter(
    cache: Cache, state: dict[str, Any], unit: str, files: dict[str, Any], packs: dict[str, Any]
) -> None:
    """Write `unit`'s entry, which takes in any entry inside it."""
    state["entries"] = {k: v for k, v in state["entries"].items() if not within(k, unit)}
    state["entries"][unit] = {"files": files, "packs": packs, "used": cache.now()}
    state["partial"] = [k for k in state["partial"] if not within(k, unit)]
