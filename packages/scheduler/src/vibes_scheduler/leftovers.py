"""What a job reads from the shared folder that nothing in the job puts there: data another job left
(docs/portable-jobs.md, "Data another job left").

`/workspace/<folder>` outside `/workspace/job` stays on one host between jobs. A job that hands such
a folder to its scripts (`env`, `requires`) runs where the folder happens to be, and stops at a
missing input everywhere else. This reads the spec and the shell scripts it names, never a machine,
so it can be wrong both ways: `doctor` warns, `where` stops calling the job a fit, and `run` does
not ask.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from pathlib import Path
from typing import Any

SHARED = re.compile(r"/workspace/(?!job(?![\w.-]))[\w.-][^\s\"'`;|&<>(){}:,$]*")
# Folders a tool fills by itself when they are empty, by the names tools give them.
FILLED = re.compile(r"CACHE|TMP|(?:^|_)HOME$|INSTALL_DIR$")
# Not inputs: search paths, where results go, the signal file a yielding job watches for.
NOT_READ = re.compile(r"^LD_LIBRARY_PATH$|^OUT(?:PUT)?S?_|^YIELD")
ASSIGN = re.compile(r"(?:^|[\s;(])([A-Za-z_]\w*)=(\"[^\"]*\"|'[^']*'|[^\s;]*)", re.MULTILINE)
VAR = re.compile(r"\$\{(\w+)(?::?[-=+]([^{}]*))?\}|\$(\w+)")
SCRIPT = re.compile(r"[\w.-]+\.sh\b")
COMMANDS = re.compile(r"&&|\|\||[;|]")
# Commands that make every path they are given, and commands that make only the last one.
MAKES_ALL = {"mkdir", "touch", "tee"}
MAKES_LAST = {"cp", "mv", "ln", "rsync"}
MAKES_NAMED = {"--out", "--output", "--target", "--prefix", "--local-dir", "-o", "-O"}
MOST = 256  # steps followed for one word: variables can name each other in a ring


def _strings(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict | list):
        for item in value.values() if isinstance(value, dict) else value:
            yield from _strings(item)


def paths(text: str) -> set[str]:
    """The shared paths in TEXT, each up to its first variable."""
    return {m[0].rstrip("/.") for m in SHARED.finditer(text)}


def _env(job: dict[str, Any]) -> Iterator[tuple[str, str]]:
    modes = job.get("modes")
    for part in (job, *(modes.values() if isinstance(modes, dict) else ())):
        for name, value in ((part.get("env") or {}) if isinstance(part, dict) else {}).items():
            yield str(name), str(value)


def reads(job: dict[str, Any]) -> set[str]:
    """The shared paths the spec demands (`requires`) or hands its scripts (`env`, in any mode)."""
    found = {p for text in _strings(job.get("requires")) for p in paths(text)}
    for name, value in _env(job):
        if not FILLED.search(name) and not NOT_READ.search(name):
            found |= paths(value)
    return found


def scripts(root: Path, job: dict[str, Any]) -> list[str]:
    """The setup and run scripts and the scripts beside them that they name, without comments."""
    todo = [root / str(job[k]) for k in ("setup_script", "run_script") if job.get(k)]
    seen: dict[Path, str] = {}
    while todo:
        path = todo.pop(0)
        if path in seen or not path.is_file():
            continue
        lines = path.read_text().replace("\\\n", " ").splitlines()
        seen[path] = "\n".join(x for x in lines if not x.lstrip().startswith("#"))
        todo += [path.parent / name for name in SCRIPT.findall(seen[path])]
    return list(seen.values())


def _values(word: str, known: dict[str, set[str]]) -> set[str]:
    """Every value WORD can take: a variable is any value it is given anywhere, or its default."""
    done, todo = set(), [word]
    for _ in range(MOST):
        if not todo:
            break
        text = todo.pop()
        m = VAR.search(text)
        if not m:
            done.add(text)
            continue
        given = known.get(m[1] or m[3], set()) | ({m[2]} if m[2] is not None else set())
        # a value naming the variable itself (`X=${X:-y}`) is its default, not a loop
        given = {VAR.sub(lambda v: v[2] or "", g) if (m[1] or m[3]) in g else g for g in given}
        todo += [text[: m.start()] + g + text[m.end() :] for g in given or {""}]
    return done


def makes(texts: list[str], env: list[tuple[str, str]]) -> set[str]:
    """The shared paths the job makes: what its scripts write, and the caches its tools fill."""
    known: dict[str, set[str]] = {}
    for name, value in [*env, *(pair for text in texts for pair in ASSIGN.findall(text))]:
        known.setdefault(name, set()).add(value.strip("\"'"))
    found = {
        p
        for name, given in known.items()
        if FILLED.search(name)
        for value in given
        for v in _values(value, known)
        for p in paths(v)
    }
    for text in texts:
        for command in COMMANDS.split(text.replace("\n", ";")):
            for word in _written(command):
                found |= {p for value in _values(word, known) for p in paths(value)}
    return found


def _written(command: str) -> list[str]:
    """The words of one shell command that name what it writes."""
    out = re.findall(r">>?\s*([^\s>&]+)", command)
    words = [w.strip("\"'()") for w in command.split()]
    while words and (
        not words[0] or "=" in words[0] or words[0] in ("then", "do", "else", "{", "!")
    ):
        words.pop(0)
    if not words:
        return out
    args = [w for w in words[1:] if not w.startswith("-")]
    pairs = list(zip(words, words[1:], strict=False))
    if words[0] in MAKES_ALL or "venv" in words[:4]:
        out += args
    elif words[0] in MAKES_LAST or words[:2] == ["git", "clone"]:
        out += args[-1:]
    elif words[0] == "tar" and any(re.fullmatch(r"-?[a-zA-Z]*x[a-zA-Z]*", w) for w in words[1:]):
        out += [to for flag, to in pairs if flag == "-C"]
    return out + [to for flag, to in pairs if flag in MAKES_NAMED]


def _within(a: str, b: str) -> bool:
    return a == b or a.startswith(b + "/")


def left_by_another(root: Path, job: dict[str, Any]) -> list[str]:
    """The shared folders (`/workspace/<folder>`) the job reads and nothing in it provides."""
    wanted = reads(job)
    if not wanted:
        return []
    given = paths("\n".join(str(up.get("dest") or "") for up in job.get("uploads") or []))
    given |= paths(str(job.get("outputs_dir") or "")) | makes(scripts(root, job), list(_env(job)))
    lost = {w for w in wanted if not any(_within(w, g) or _within(g, w) for g in given)}
    return sorted({"/".join(w.split("/")[:3]) for w in lost})
