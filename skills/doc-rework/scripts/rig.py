#!/usr/bin/env python3
"""The doc-rework rig's scripted parts (briefs, turn order, install and checks).

Run from the home base (the repo whose `.agents/` lets workers write into vibes-repo; football-scans):

    python3 <path>/rig.py drive <slug> <path-under-skills>   # ledger || outline+rewrite, audit, second pass, re-audit
    python3 <path>/rig.py install <slug>                     # copy candidates live, list inbound mentions, broken links
    python3 <path>/rig.py lost <slug> [N]                    # 8-word chunks of the original missing from the candidates

`<path-under-skills>` is e.g. `toolchain/references/commands.md`. Scratch is `$REWORK_SCRATCH` (default
`.local/work/doc-rework/` under the cwd), one folder per slug. The vibes-repo is this file's repo.
Workers write candidates only in scratch; `install` is the lead's (or the manager's) step.
"""

# ruff: noqa: E501  (the brief templates are prose wrapped to the document width)

import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

VR = pathlib.Path(__file__).resolve().parents[3]
HOME = pathlib.Path.cwd()
BASE = pathlib.Path(os.environ.get("REWORK_SCRATCH", HOME / ".local/work/doc-rework"))
MINUTES = os.environ.get(
    "REWORK_MINUTES", "480"
)  # the ceiling; never a short limit (agent-workers)


def prepare(slug: str, path: str) -> pathlib.Path:
    d = BASE / slug
    (d / "orig").mkdir(parents=True, exist_ok=True)
    (d / "out").mkdir(exist_ok=True)
    src = VR / "skills" / path
    shutil.copy(src, d / "orig" / src.name)
    sibs = sorted(
        str(p.relative_to(VR)) for p in (VR / "skills" / path.split("/")[0]).rglob("*.md")
    )
    S = str(d)
    common = (
        f"Repo root: the cwd. Everything you read is under {VR}. Scratch folder: `{S}/`. The original is\n"
        f"copied to `{S}/orig/{src.name}` (live: `{VR}/skills/{path}`). Never edit live files and never\n"
        "commit; write only in the scratch folder. Markdown files of the same skill (read what you need to\n"
        "tell what is already homed elsewhere):\n" + "\n".join(f"- {s}" for s in sibs) + "\n"
    )
    (d / "brief-t1.md").write_text(
        f"""# Brief for terra: fact ledger only (one document, one job)

You are the auditor in a document-rework rig. This turn is ONLY the fact ledger. No diagnosis, no
audit, no rewriting.

{common}
Write `{S}/ledger.md`: every fact in `orig/{src.name}` as numbered items, each with its line range:
rules, thresholds and numbers (with units), names, commands and flags, paths, pointers/links,
definitions, enumerated sets, and the reason a rule depends on to be applied. One line per item,
terse. Tag an item `[num]` if it holds a number, command or name that must not change. Do not skip
items to be brief; do not merge two rules into one item. Reply with one line: the item count and the
file path.
"""
    )
    (d / "brief-h1.md").write_text(
        f"""# Brief for hydrogen: outline, then rewrite (candidates in scratch only)

You are the writer in a document-rework rig; a terra auditor checks your work against a fact ledger
afterwards. The goal is a document that is easier to comprehend, better organized and easier to edit
next time, WITHOUT losing a rule. Shorter is NOT the goal: never target a line or word count, never
join lines or write in shorthand.

{common}
## Read first
1. `{VR}/docs/documents.md` (the document policy: one domain per document; the hierarchy and
   promotion ladder; the router duty; length is a signal, thresholds 300 warn / 500 split-or-exempt /
   SKILL.md aims under 200; protected list in its Rules item 8; house width 100 columns).
2. The original (`orig/{src.name}`) and, for what is homed elsewhere, its sibling files above.
3. Skill standard (Anthropic skill-creator): SKILL.md frontmatter `name` and `description` (the
   description carries what it does AND all "when to use" triggers); progressive disclosure;
   references linked from SKILL.md with guidance on when to read each; a reference over 300 lines has
   a table of contents; imperative form; explain why instead of shouting; define output formats; lean.

## Step 1: outline (write `{S}/out/outline.md`, no prose yet)
The document's domain in one sentence; what is mixed in from another owner; topics hidden under one
heading; sub-domains distinct enough to move out (to `references/<topic>.md`, or an existing sibling
that already owns it); then the new structure: each section's one topic, which original line ranges go
in it, what moves to which file, anything you propose to drop and why. Split by topic seam, not by
size. Keep the path (what to do, in order) in the main file and route to the rest with a one-line
reason each ("read X when Y").

## Step 2: rewrite to the outline
Write the new files under `{S}/out/files/` at their live paths relative to `{VR}/skills/` (e.g.
`out/files/{path}`; a new reference is `out/files/<skill>/references/<topic>.md`). If an existing
sibling must gain a moved fact, write its full new text there too and say so. Each new file opens with
its domain, why it exists and what it teaches, and routes to neighbours. Keep every rule, number,
command, flag, path, name and enumerated set exactly (the protected list). Keep an incident only if
the rule cannot be applied without it; otherwise the rule stays and the story goes (list it under
dropped). No stubs left behind. Links are relative and must resolve from the file's live location.
{
            '''
## This is a SKILL.md
Keep frontmatter `name` and every trigger in `description` (reword only to stay accurate). Aim under
200 lines by moving detail to references by topic seam, never by trimming prose. The body is the path:
what to do, in order, with the rules that bind it; every reference is linked with "read X when Y".
'''
            if src.name == "SKILL.md"
            else ""
        }
## Reply (short)
Domain sentence; files with line counts; what moved where (one line each); dropped on purpose with
reasons; RED (rules you could not place or are unsure were kept), YELLOW, GREEN.
"""
    )
    return d


def audit_brief(d: pathlib.Path, rnd: str) -> None:
    S = str(d)
    (d / f"brief-{rnd}.md").write_text(
        f"""# Brief for terra: audit the rewrite against your ledger (this turn is ONLY the audit)

You wrote `{S}/ledger.md` from `orig/`. A writer produced candidate files under `{S}/out/files/`
(with `{S}/out/outline.md`; a new or changed sibling file there is a home too). Do not edit any file but
your audit output. Write `{S}/audit-{rnd}.md`:

1. Verdicts, one line per ledger item, in ledger order: `n kept`, `n changed (what moved in meaning)`,
   `n moved (to <file>:<heading>)`, `n dropped`; tag `rationale-only` when only a reason or incident
   went. For every `moved` check the home really holds the fact. List every changed number, command or
   name first, in a section at the top.
2. `invented`: facts in the candidates not in the original.
3. Domain policy followed, as a verdict per point against `{VR}/docs/documents.md` (read it): one
   domain per file; hierarchy and promotion; router duty (domain, why it exists, what it teaches, routes
   to sub-domains and neighbours with a reason); length signals (lines per file against 300/500,
   SKILL.md aims under 200, contents list past 300; length is never a reason to trim); no
   contradictions; links resolve from the live location (check relative paths). If the file is a
   SKILL.md also check the skill-creator standard: frontmatter name, description with all triggers,
   references linked with when-to-read.
4. A summary on top: counts per verdict, then RED/YELLOW/GREEN with the items.
Reply with one line: counts and the file path.
"""
    )


def reaudit_brief(d: pathlib.Path, rnd: str, prev: str) -> None:
    S = str(d)
    (d / f"brief-{rnd}.md").write_text(
        f"""# Brief for terra: re-audit after the writer's second pass (this turn is ONLY the re-audit)

The writer revised `{S}/out/files/` after your `audit-{prev}.md` (see `out/outline.md`). Re-audit and
write `{S}/audit-{rnd}.md`:

1. Whether each finding in your previous audit (Invented, every PARTIAL/WARNING/YELLOW/RED) is
   resolved, one line each.
2. Re-run the ledger check on the new text: list ONLY ledger items now `changed`, `dropped` or `moved`
   to a home that does not hold them (do not re-list items that are fine), plus anything `invented`;
   re-read your own first verdicts for any you now think wrong.
3. The domain-policy verdict again, per point, including links resolving from the live locations (all
   files, new ones counted as installed) and files over 300 lines having a contents list.
4. Summary on top: RED/YELLOW/GREEN.
Reply with one line and the file path.
"""
    )


def launch(d, worker, brief, out, thread=None):
    cmd = [
        "uv",
        "run",
        "--no-sync",
        "python",
        "-m",
        "rig_core.worker",
        worker,
        "--brief",
        str(d / brief),
        "--out",
        str(d / out),
        "--minutes",
        MINUTES,
        "--detach",
    ]
    if thread:
        cmd += ["--thread", thread]
    (d / out).unlink(missing_ok=True)
    subprocess.run(cmd, cwd=HOME, check=True, stdout=subprocess.DEVNULL)


def wait(d, out):
    while not (d / out).exists() or (d / out).stat().st_size == 0:
        time.sleep(5)
    time.sleep(1)
    r = json.load(open(d / out))
    if r.get("error"):
        raise SystemExit(f"{d.name} {out} error: {r['error']}")
    return r


def drive(slug, path):
    d = prepare(slug, path)
    launch(d, "terra", "brief-t1.md", "result-t1.json")
    launch(d, "hydrogen", "brief-h1.md", "result-h1.json")
    tt, ht = wait(d, "result-t1.json")["thread"], wait(d, "result-h1.json")["thread"]
    audit_brief(d, "t2")
    launch(d, "terra", "brief-t2.md", "result-t2.json", tt)
    wait(d, "result-t2.json")
    (d / "brief-h2.md").write_text(
        f"""# Second pass (hydrogen): the terra audit's findings

Same scratch folder and rules as your first turn (candidates only in `out/files/`; no length targets;
nothing protected changes). Read `{d}/audit-t2.md`. Resolve every finding that is RED, YELLOW,
PARTIAL, WARNING or listed under Invented or changed, by the smallest edit that fixes it (a seam
finding means moving that topic to a reference by its seam, not trimming). If you disagree with a
finding, say why in your reply and leave the text. Router duty: every neighbour route has a "read X
when Y" reason; every file over 300 lines at the 100-column count has a contents list. Update
`out/outline.md` if the structure changed. Reply short: files with line counts, what changed, what you
declined, RED/YELLOW/GREEN.
"""
    )
    launch(d, "hydrogen", "brief-h2.md", "result-h2.json", ht)
    wait(d, "result-h2.json")
    reaudit_brief(d, "t3", "t2")
    launch(d, "terra", "brief-t3.md", "result-t3.json", tt)
    wait(d, "result-t3.json")
    print("DONE", slug)


def install(slug):
    d = BASE / slug
    new = set()
    for p in (d / "out/files").rglob("*.md"):
        rel = p.relative_to(d / "out/files")
        dst = VR / "skills" / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(p, dst)
        new.add("skills/" + rel.as_posix())
        print("installed", dst.relative_to(VR))
    orig = next((d / "orig").glob("*.md")).read_text()
    heads = [h.strip("# ").strip() for h in re.findall(r"^#{2,3} .+$", orig, re.M)]
    files = subprocess.check_output(
        ["git", "ls-files", "*.md", "*.ts", "*.py"], cwd=VR, text=True
    ).split()
    stems = {slug, next((d / "orig").glob("*.md")).stem} - {"SKILL"}
    print(
        "--- headings of the original mentioned in other files (check each still points at the right file):"
    )
    for f in files:
        if f in new:
            continue
        t = (VR / f).read_text(errors="ignore").replace("\n", " ")
        for h in heads:
            for m in re.finditer(re.escape(h), t):
                near = t[max(0, m.start() - 150) : m.end() + 150]
                if len(h) > 8 and any(k in near for k in stems):
                    print(f'  {f}: "{h}"')
                    break
    print("--- broken relative links:")
    for f in files:
        if not f.endswith(".md") or f.startswith(".devnotes"):
            continue
        for m in re.finditer(r"\]\((?!https?:|#|mailto:)([^)\s]+)\)", (VR / f).read_text()):
            t = m.group(1).split("#")[0]
            if t and t != "..." and not (VR / f).parent.joinpath(t).resolve().exists():
                print("  ", f, "->", m.group(1))


def lost(slug, n=25):
    d = BASE / slug
    norm = lambda s: re.sub(r"\s+", " ", s).strip()  # noqa: E731
    new = norm(" ".join(p.read_text() for p in (d / "out/files").rglob("*.md")))
    w = norm(next((d / "orig").glob("*.md")).read_text()).split(" ")
    miss = [c for i in range(0, len(w) - 8, 4) if (c := " ".join(w[i : i + 8])) not in new]
    print(
        len(miss),
        "of",
        len(w) // 4,
        "8-word chunks of the original are not verbatim in the candidates",
    )
    for m in miss[:n]:
        print(" -", m)


if __name__ == "__main__":
    cmd, *a = sys.argv[1:] or ["--help"]
    {"drive": drive, "install": install, "lost": lost}.get(cmd, lambda *_: print(__doc__))(*a)
