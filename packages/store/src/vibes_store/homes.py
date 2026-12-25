"""Product homes (docs/homes.md): one declaration per repo, `storage/homes.json`, says where each
product's record is, where its mirrors are, and how each machine reads it; `home(name)` is the one
resolver. No fallbacks: a product without a reading on this machine raises, naming the file.

Stdlib only."""

from __future__ import annotations

import json
import os
import re
import sys
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

FILE = Path("storage") / "homes.json"
_NAME = re.compile(r"^[a-z0-9][a-z0-9._-]*$")


class HomesError(Exception):
    """homes.json is missing or malformed, or a product has no home on this machine."""


@dataclass(frozen=True)
class Ref:
    """`<volume>:<path>`: a folder on a declared volume (`gdrive:media-guides-ocr`)."""

    volume: str
    path: str

    @classmethod
    def parse(cls, text: object, where: str) -> Ref:
        if not isinstance(text, str) or ":" not in text:
            raise HomesError(f"{where}: {text!r} is not <volume>:<path>")
        volume, path = text.split(":", 1)
        if not _NAME.match(volume):
            raise HomesError(f"{where}: {volume!r} is not a volume name")
        parts = [p for p in path.split("/") if p]
        if path.startswith("/") or ".." in parts:
            raise HomesError(f"{where}: {path!r} must be relative to the volume, without ..")
        return cls(volume, "/".join(parts))

    def __str__(self) -> str:
        return f"{self.volume}:{self.path}"


@dataclass(frozen=True)
class Volume:
    """A storage volume and where it is on each machine that has it (`rclone`: its remote)."""

    name: str
    at: Mapping[str, str]
    rclone: str | None = None


@dataclass(frozen=True)
class Product:
    name: str
    record: Ref
    mirrors: tuple[Ref, ...] = ()
    read: Mapping[str, Ref] = field(default_factory=dict)


def detect_machine(
    env: Mapping[str, str] | None = None,
    platform: str | None = None,
    content: Path = Path("/content"),
) -> str:
    """`VIBES_MACHINE`, else `colab` (a `/content` folder and a `COLAB_*` variable), else `mac`
    on darwin; anything else raises: set `VIBES_MACHINE`."""
    env = os.environ if env is None else env
    platform = sys.platform if platform is None else platform
    if env.get("VIBES_MACHINE"):
        return env["VIBES_MACHINE"]
    if content.is_dir() and any(k.startswith("COLAB_") for k in env):
        return "colab"
    if platform == "darwin":
        return "mac"
    raise HomesError(f"cannot tell which machine this is (platform {platform}): set VIBES_MACHINE")


def find_repo(start: Path | None = None) -> Path:
    """The nearest folder at or above `start` (default: the working folder) holding homes.json."""
    start = (start or Path.cwd()).resolve()
    for d in (start, *start.parents):
        if (d / FILE).is_file():
            return d
    raise HomesError(f"no {FILE} at or above {start}")


def _obj(v: object, where: str) -> dict[str, object]:
    if not isinstance(v, dict):
        raise HomesError(f"{where} must be an object")
    return v


@dataclass(frozen=True)
class CacheSpec:
    """The repo's fetch cache (`vibes_store.cache`): the Drive folder that holds the record, the
    folder under `.local/` the copies go to, its budget and the free space a fetch leaves."""

    drive: str  # an rclone folder: `gdrive,root_folder_id=root:projects/<repo>`
    dir: str
    budget_gib: float
    keep_free_gib: float = 15.0
    exclude: tuple[str, ...] = ()  # never filed: names, folder names or paths, as patterns
    # A folder whose record has another path on Drive: (key, path there), the longest key first.
    elsewhere: tuple[tuple[str, str], ...] = ()

    @classmethod
    def parse(cls, raw: object, where: str) -> CacheSpec:
        o = _obj(raw, where)
        known = {"$comment", "drive", "dir", "budget_gib", "keep_free_gib", "exclude", "elsewhere"}
        extra = set(o) - known
        if extra:
            raise HomesError(f"{where}: unknown keys {sorted(extra)}")
        drive, folder = o.get("drive"), o.get("dir")
        if not isinstance(drive, str) or ":" not in drive or drive.endswith(":"):
            raise HomesError(f"{where}: drive must be an rclone folder, <remote>:<path>")
        parts = Path(folder).parts if isinstance(folder, str) else ()
        if len(parts) < 2 or parts[0] != ".local" or ".." in parts:
            raise HomesError(f"{where}: dir must be a folder under .local/")
        sizes = []
        for key, value in (("budget_gib", None), ("keep_free_gib", 15.0)):
            n = o.get(key, value)
            if not isinstance(n, int | float) or n < 0:
                raise HomesError(f"{where}: {key} is a number of GiB")
            sizes.append(float(n))
        never = o.get("exclude", [])
        if not isinstance(never, list) or not all(isinstance(p, str) and p for p in never):
            raise HomesError(f"{where}: exclude is a list of patterns")
        moved = o.get("elsewhere", {})
        if not isinstance(moved, dict) or not all(
            isinstance(p, str) and p and p == p.strip("/") and ".." not in p.split("/")
            for pair in moved.items()
            for p in pair
        ):
            raise HomesError(f"{where}: elsewhere maps a path to its path on Drive")
        return cls(
            drive.rstrip("/"),
            "/".join(parts),
            *sizes,
            exclude=tuple(never),
            elsewhere=tuple(sorted(moved.items(), key=lambda pair: -len(pair[0]))),
        )


class Homes:
    """A parsed homes.json for one repo."""

    def __init__(
        self,
        repo: Path,
        volumes: dict[str, Volume],
        products: dict[str, Product],
        cache: CacheSpec | None = None,
    ):
        self.cache = cache
        self.repo = repo
        self.volumes = volumes
        self.products = products

    @classmethod
    def load(cls, repo: Path | None = None) -> Homes:
        repo = find_repo() if repo is None else repo
        path = repo / FILE
        if not path.is_file():
            raise HomesError(f"{path} does not exist")
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            raise HomesError(f"{path} is not valid JSON: {e}") from e
        return cls.parse(repo, raw, str(path))

    @classmethod
    def parse(cls, repo: Path, raw: object, where: str = str(FILE)) -> Homes:
        top = _obj(raw, where)
        extra = set(top) - {"$comment", "volumes", "products", "cache"}
        if extra:
            raise HomesError(f"{where}: unknown keys {sorted(extra)}")
        volumes: dict[str, Volume] = {}
        for name, v in _obj(top.get("volumes", {}), f"{where} volumes").items():
            o = _obj(v, f"volume {name}")
            rclone = o.get("rclone")
            at = {
                m: p for m, p in o.items() if m not in ("rclone", "$comment") and isinstance(p, str)
            }
            if len(at) != len(set(o) - {"rclone", "$comment"}) or not all(at.values()):
                raise HomesError(f"volume {name}: every machine's path must be a string")
            if rclone is not None and not isinstance(rclone, str):
                raise HomesError(f"volume {name}: rclone must be a remote string")
            volumes[name] = Volume(name, at, rclone)
        products: dict[str, Product] = {}
        for name, p in _obj(top.get("products", {}), f"{where} products").items():
            o = _obj(p, f"product {name}")
            extra = set(o) - {"$comment", "record", "mirrors", "read"}
            if extra:
                raise HomesError(f"product {name}: unknown keys {sorted(extra)}")
            if "record" not in o:
                raise HomesError(f"product {name}: no record")
            mirrors = o.get("mirrors", [])
            if not isinstance(mirrors, list):
                raise HomesError(f"product {name}: mirrors must be a list")
            products[name] = Product(
                name,
                Ref.parse(o["record"], f"product {name} record"),
                tuple(Ref.parse(m, f"product {name} mirrors") for m in mirrors),
                {
                    m: Ref.parse(r, f"product {name} read.{m}")
                    for m, r in _obj(o.get("read", {}), f"product {name} read").items()
                },
            )
        cache = CacheSpec.parse(top["cache"], f"{where} cache") if "cache" in top else None
        return cls(repo, volumes, products, cache)

    def product(self, name: str) -> Product:
        if name not in self.products:
            raise HomesError(f"no product {name!r} in {self.repo / FILE}")
        return self.products[name]

    def volume_path(self, volume: str, machine: str) -> Path:
        """Where `volume` is on `machine`: repo-relative, `~` or absolute in the file."""
        if volume not in self.volumes:
            raise HomesError(f"no volume {volume!r} in {self.repo / FILE}")
        at = self.volumes[volume].at
        if machine not in at:
            raise HomesError(
                f"volume {volume!r} is not on machine {machine!r} "
                f"(declared: {', '.join(sorted(at)) or 'none'}) in {self.repo / FILE}"
            )
        p = Path(at[machine]).expanduser()
        return p if p.is_absolute() else self.repo / p

    def where(self, ref: Ref, machine: str) -> Path:
        base = self.volume_path(ref.volume, machine)
        return base / ref.path if ref.path else base

    def home(self, name: str, machine: str | None = None) -> Path:
        """The folder `name` is read from on this machine; raises when it declares no reading."""
        prod = self.product(name)
        machine = machine or detect_machine()
        if machine not in prod.read:
            raise HomesError(
                f"product {name!r} has no reading on machine {machine!r} "
                f"(declared: {', '.join(sorted(prod.read)) or 'none'}) in {self.repo / FILE}"
            )
        return self.where(prod.read[machine], machine)

    def problems(self) -> list[str]:
        """What is wrong with the declaration (empty when it is sound)."""
        out: list[str] = []
        for v in self.volumes.values():
            if not _NAME.match(v.name):
                out.append(f"volume {v.name!r}: not a volume name")
        for p in self.products.values():
            say = f"product {p.name}:"
            refs = [("record", p.record), *(("mirrors", m) for m in p.mirrors)]
            refs += [(f"read.{m}", r) for m, r in p.read.items()]
            for what, ref in refs:
                if ref.volume not in self.volumes:
                    out.append(f"{say} {what} {ref} names unknown volume {ref.volume!r}")
            for m, ref in p.read.items():
                vol = self.volumes.get(ref.volume)
                if vol and m not in vol.at:
                    out.append(f"product {p.name}: read.{m} is on {ref.volume!r}, not on {m!r}")
                if ref != p.record and ref not in p.mirrors:
                    out.append(f"{say} read.{m} {ref} is neither the record nor a mirror")
            if p.record in p.mirrors:
                out.append(f"product {p.name}: the record {p.record} is also listed as a mirror")
            if len(set(p.mirrors)) != len(p.mirrors):
                out.append(f"product {p.name}: a mirror is listed twice")
        return out


def load(repo: Path | None = None) -> Homes:
    return Homes.load(repo)


def home(name: str, *, repo: Path | None = None, machine: str | None = None) -> Path:
    """The folder product `name` is read from on this machine (`storage/homes.json`)."""
    return Homes.load(repo).home(name, machine)


def record(name: str, *, repo: Path | None = None) -> Ref:
    """Where product `name`'s record is."""
    return Homes.load(repo).product(name).record


def mirrors(name: str, *, repo: Path | None = None) -> tuple[Ref, ...]:
    """Product `name`'s declared mirrors."""
    return Homes.load(repo).product(name).mirrors


def check(repo: Path | None = None) -> list[str]:
    """Problems with the repo's homes.json; a malformed file is one problem, not a raise."""
    try:
        return Homes.load(repo).problems()
    except HomesError as e:
        return [str(e)]


def main(argv: list[str] | None = None) -> int:
    """`python -m vibes_store.homes check [repo]` or `home <name> [repo]`."""
    args = sys.argv[1:] if argv is None else argv
    if not args or args[0] not in ("check", "home") or (args[0] == "home" and len(args) < 2):
        print("usage: python -m vibes_store.homes check [repo] | home <name> [repo]")
        return 2
    try:
        if args[0] == "check":
            problems = check(Path(args[1]) if len(args) > 1 else None)
            for p in problems:
                print(p)
            return 1 if problems else 0
        print(home(args[1], repo=Path(args[2]) if len(args) > 2 else None))
        return 0
    except HomesError as e:
        print(e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
