"""A `uv.lock` change: the members that use what moved run their tests (docs/selection.md).

The lock records every package (name, version, source) and what each depends on, so a change
names its packages: those whose version, source or dependencies moved, appeared or went away. A
workspace member (an `editable` or `virtual` source) is reached when it uses one of them, directly
or through other packages; its tests run. A moved package that only the root project uses
(pytest, the linters, the test tooling: the root's package entry, or the manifest's dependency
groups when the root has no `[project]`) reaches every test. A change to the lock's own
settings (the Python range, the resolution markers or options, the member list, overrides; the
root's own groups are read as packages instead) reaches every test, and so does a lock that
cannot be read.
"""

import json
import tomllib

# Every top-level key but the packages is a setting of the lock as a whole.
SETTINGS_SKIPPED = ("package",)
MANIFEST_IN_PACKAGES = ("dependency-groups", "default-groups")
ROOT = "<workspace root>"


def _deps(package: dict) -> set[str]:
    names = {d["name"] for d in package.get("dependencies", [])}
    for group in (package.get("optional-dependencies", {}), package.get("dev-dependencies", {})):
        for deps in group.values():
            names.update(d["name"] for d in deps)
    return names


def _identity(package: dict) -> str:
    """What a package is, for "did it move". A member's own version is left out: the release
    ceremony bumps member versions on every PR that versions, and no test can tell."""
    source = package.get("source", {})
    member = "editable" in source or "virtual" in source  # a workspace package: version is ours
    return json.dumps(
        {
            "version": None if member else package.get("version"),
            "source": source,
            "deps": sorted(_deps(package)),
        },
        sort_keys=True,
    )


def _setting(lock: dict, key: str) -> object:
    """A lock setting as it bears on the tests. The manifest's root dependency groups (and which
    are installed by default) repeat what the root project's package entry and the packages it
    pulls in already record, so the package comparison decides them."""
    value = lock.get(key)
    if key == "manifest" and isinstance(value, dict):
        return {k: v for k, v in value.items() if k not in MANIFEST_IN_PACKAGES}
    return value


def _packages(lock: dict) -> dict[str, dict]:
    return {p["name"]: p for p in lock.get("package", [])}


def reach(old_text: str, new_text: str) -> tuple[str, set[str]]:
    """Why every test runs ("" when the lock leaves it to the members), and the member folders
    (`packages/x`) whose tests the change reaches."""
    try:
        old, new = tomllib.loads(old_text), tomllib.loads(new_text)
    except tomllib.TOMLDecodeError as err:
        return f"uv.lock could not be read ({err})", set()
    for key in sorted({*old, *new} - set(SETTINGS_SKIPPED)):
        if _setting(old, key) != _setting(new, key):
            return f"uv.lock's {key} changed", set()
    before, after = _packages(old), _packages(new)
    moved = {
        name
        for name in {*before, *after}
        if name not in before
        or name not in after
        or _identity(before[name]) != _identity(after[name])
    }
    if not moved:
        return "", set()
    users: dict[str, set[str]] = {}
    for name, package in after.items():
        for dep in _deps(package):
            users.setdefault(dep, set()).add(name)
    for lock in (old, new):  # a root without [project]: its groups live only in the manifest
        for group in lock.get("manifest", {}).get("dependency-groups", {}).values():
            for requirement in group:
                users.setdefault(requirement["name"], set()).add(ROOT)
    members: set[str] = set()
    for name in sorted(moved):
        using = _closure(name, users)
        folders = {_member(u, before, after) for u in using} | ({"."} if ROOT in using else set())
        reached = {folder for folder in folders if folder and folder != "."}
        if not reached and "." in folders:
            return f"uv.lock moved {name}, which only the root project uses", set()
        members |= reached
    return "", members


def _member(name: str, before: dict[str, dict], after: dict[str, dict]) -> str | None:
    """The folder of a workspace package (an `editable` or `virtual` source; the root is `.`)."""
    source = after.get(name, before.get(name, {})).get("source", {})
    return source.get("editable") or source.get("virtual")


def _closure(name: str, users: dict[str, set[str]]) -> set[str]:
    """The package and everything that uses it, directly or through others."""
    seen = {name}
    todo = [name]
    while todo:
        for user in users.get(todo.pop(), ()):
            if user not in seen:
                seen.add(user)
                todo.append(user)
    return seen
