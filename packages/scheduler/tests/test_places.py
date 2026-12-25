"""Design goal: `places` prints one short row per place (this Mac's `.local`, each host that keeps
things, each repo on Drive and the account) with used, budget, change since the last run and the
biggest folders; a place that does not answer is a line, and the history lets growth show."""

from __future__ import annotations

import json
import time
from typing import Any

from vibes_scheduler import places

from .conftest import FakeRemote, drive_answer

GIB = 2**30


def test_every_place_is_a_row_and_growth_shows(world, runner, tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    local = world.repo_root / ".local"
    local.mkdir(exist_ok=True)
    (local / "asset.json").write_text(json.dumps({"designation": "keep", "budget_gib": 2}))
    tree = tmp_path / "drive" / "fixture" / "layers"
    tree.mkdir(parents=True)
    (tree / "data").write_bytes(b"x" * 100)
    drive = drive_answer(tmp_path / "drive", "gdrive,root_folder_id=root:projects", {"used": GIB})
    mib = {"now": 3 * 1024 * 1024}

    def answer(argv: list[str], **kw: Any) -> tuple[int, str]:
        if argv[0] == "du":
            return 0, f"{mib['now']}\t{local}/work\n{mib['now']}\t{local}\n"
        return drive(argv, **kw)

    runner(answer)
    down = FakeRemote().reply("du -k -d 2", 255, "")
    assert places.places(world.repo(), lambda _conf: down) == 0
    first = capsys.readouterr().out.splitlines()
    by_name = {line.split("  ")[0]: line for line in first}
    assert "3.0" in by_name["Mac .local fixture"] and "2.0 OVER" in by_name["Mac .local fixture"]
    assert "unreachable" in by_name["box:host"]
    assert (
        "1024.0" in by_name["Drive projects/fixture"]
        and "layers" in by_name["Drive projects/fixture"]
    )
    assert "Drive account" in by_name
    mib["now"] += 1024 * 1024
    places.places(world.repo(), lambda _conf: down)
    out = capsys.readouterr().out
    assert "+1.0" in out
    assert out.splitlines()[-1] == "ATTENTION over budget: Mac .local fixture by 2.0 GiB"
    assert len(places.history(world.repo())) == 2


def test_the_last_line_names_what_grew_over_a_week() -> None:
    now = time.time()
    day = 86400

    def check(ago: float, used: int) -> dict[str, object]:
        at = time.strftime("%Y-%m-%dT%H:%M", time.localtime(now - ago * day))
        return {"at": at, "used": {"box:jobs": used * GIB}}

    checks = [check(20, 1), check(8, 10), check(1, 39)]
    grew = places.verdict([places.Place("box:jobs", 40 * GIB)], checks, now)
    assert grew == "ATTENTION grew over 20 GiB in a week: box:jobs by 30.0 GiB"
    assert places.verdict([places.Place("box:jobs", 25 * GIB)], checks, now).startswith("OK")
    assert places.verdict([places.Place("box:jobs")], checks, now).startswith("OK")


def test_a_repo_with_a_fetch_cache_says_what_is_only_there(world) -> None:  # type: ignore[no-untyped-def]
    repo = world.repo()
    assert places.unfiled(repo) is None  # no storage/homes.json
    cache = {"drive": "g:p", "dir": ".local/archive", "budget_gib": 1}
    for path, text in (
        ("storage/homes.json", json.dumps({"cache": cache})),
        (".local/archive/a/b", "x"),
    ):
        (world.repo_root / path).parent.mkdir(parents=True, exist_ok=True)
        (world.repo_root / path).write_text(text)
    assert places.unfiled(repo) == f"CACHE {repo.label}: 0.0 GiB unfiled, 0.0 GiB changed"
