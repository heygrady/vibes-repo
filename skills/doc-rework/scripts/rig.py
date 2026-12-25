#!/usr/bin/env python3
"""The mechanical steps of doc-rework: link checks, inbound mentions and the blind pair.

    python3 rig.py links <file>...                    relative links and anchors that do not resolve
    python3 rig.py mentions <path>                    files that link to this document
    python3 rig.py compare <old> <new> --out <folder> a blind A and B pair, with the key in key.json

`links` accepts drafts in scratch: `--as <live path>` checks one draft as if it were already there.
"""

import argparse
import json
import re
import secrets
import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

LINK = re.compile(r"!?\[(?:[^\[\]]|\[[^\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)")
DEFINITION = re.compile(r"^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s|$)")
FENCE = re.compile(r"^\s*(?:>\s*)*(`{3,}|~{3,})")
HEADING = re.compile(r"^#{1,6}\s+(.*?)\s*#*\s*$")
EXTERNAL = re.compile(r"^[a-z][a-z0-9+.-]*:", re.IGNORECASE)


def prose(text: str) -> list[tuple[int, str]]:
    """The lines outside fenced code and block quotes, numbered from 1, without inline code."""
    kept, fence = [], ""
    for number, line in enumerate(text.splitlines(), 1):
        mark = FENCE.match(line)
        if mark and not fence:
            fence = mark[1]
        elif mark and mark[1][0] == fence[0] and len(mark[1]) >= len(fence):
            fence = ""
        elif not fence and not line.lstrip().startswith(">"):
            kept.append((number, re.sub(r"(`+)(?!`).+?(?<!`)\1(?!`)", "", line)))
    return kept


def anchors(path: Path) -> set[str]:
    """The heading anchors GitHub makes for a Markdown file."""
    seen: dict[str, int] = {}
    found, fence = set(), ""
    for line in path.read_text().splitlines():
        mark = FENCE.match(line)
        if mark:
            fence = "" if fence and mark[1][0] == fence[0] else fence or mark[1]
            continue
        heading = None if fence else HEADING.match(line)
        if heading is None:
            continue
        title = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", heading[1])
        slug = re.sub(r"[^\w\- ]", "", title.lower()).replace(" ", "-")
        count = seen.get(slug, 0)
        seen[slug] = count + 1
        found.add(f"{slug}-{count}" if count else slug)
    return found


def targets(text: str) -> list[tuple[int, str]]:
    found = []
    for number, line in prose(text):
        found += [(number, match) for match in LINK.findall(line)]
        definition = DEFINITION.match(line)
        if definition:
            found.append((number, definition[1]))
    return [(number, target) for number, target in found if not EXTERNAL.match(target)]


def broken(path: Path, live: Path) -> list[str]:
    problems = []
    for number, target in targets(path.read_text()):
        name, _, anchor = unquote(target).partition("#")
        home = (live.parent / name).resolve() if name else path
        if home == live.resolve():
            home = path
        if not home.exists():
            problems.append(f"{path}:{number}: no such file: {target}")
        elif anchor and home.suffix == ".md" and anchor not in anchors(home):
            problems.append(f"{path}:{number}: no such heading: {target}")
    return problems


def links(files: list[Path], live: Path | None) -> int:
    problems = [line for path in files for line in broken(path, live or path)]
    print("\n".join(problems) or f"{len(files)} files, every relative link resolves")
    return 1 if problems else 0


def mentions(path: Path) -> int:
    goal = path.resolve()
    git = ["git", "-C", str(goal.parent if goal.parent.is_dir() else Path.cwd())]
    top = Path(subprocess.check_output([*git, "rev-parse", "--show-toplevel"], text=True).strip())
    listed = subprocess.check_output(
        ["git", "-C", str(top), "ls-files", "-co", "--exclude-standard", "*.md"], text=True
    )
    for name in listed.splitlines():
        page = top / name
        if not page.is_file() or page.resolve() == goal:
            continue
        for number, target in targets(page.read_text()):
            if (page.parent / unquote(target).partition("#")[0]).resolve() == goal:
                print(f"{name}:{number}: {target}")
    return 0


def compare(old: Path, new: Path, out: Path) -> int:
    out.mkdir(parents=True, exist_ok=True)
    pair = {"old": old, "new": new}
    first = secrets.choice(["old", "new"])
    order = {"A": first, "B": "new" if first == "old" else "old"}
    for label, which in order.items():
        shutil.copyfile(pair[which], out / f"{label}.md")
    (out / "key.json").write_text(json.dumps(order) + "\n")
    print(f"{out}/A.md and {out}/B.md; the key is in {out}/key.json, for after the verdict")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("links", help="relative links and anchors that do not resolve")
    check.add_argument("files", nargs="+", type=Path)
    check.add_argument("--as", dest="live", type=Path, help="check one draft at this live path")
    who = commands.add_parser("mentions", help="files that link to this document")
    who.add_argument("path", type=Path)
    blind = commands.add_parser("compare", help="make the blind A and B pair")
    blind.add_argument("old", type=Path)
    blind.add_argument("new", type=Path)
    blind.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    if args.command == "links":
        if args.live and len(args.files) > 1:
            parser.error("--as takes one file")
        return links(args.files, args.live)
    if args.command == "mentions":
        return mentions(args.path)
    return compare(args.old, args.new, args.out)


if __name__ == "__main__":
    sys.exit(main())
