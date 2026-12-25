"""Design goal: a folder something links into is found however the link is written: absolute,
relative, or through another link, also when the root itself is reached through one. A host that
does not answer gives no answer, so the folder stays."""

from __future__ import annotations

import pytest
from vibes_scheduler.links import linked_into
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote

RUN = "/h/jobs/runs/a"


def found(world, out: str, rc: int = 0) -> list[str] | None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("-type l -exec", rc, out)
    return linked_into(Session(world.repo_root / ".local" / "state", "t", host), "/h/jobs", RUN)


@pytest.mark.parametrize(
    "line",
    [
        f"/h/jobs/assets/w\t{RUN}/out\t{RUN}/out",  # absolute
        "/h/jobs/assets/w\t../runs/a/out\t/h/jobs/runs/a/out",  # relative
        "/h/jobs/runs/b/in\t../a\t/h/jobs/runs/a",  # relative, to the folder itself
        "/h/jobs/assets/w\tvia/out\t/h/jobs/runs/a/out",  # through another link
    ],
)
def test_every_way_of_linking_is_seen(world, line: str) -> None:  # type: ignore[no-untyped-def]
    assert found(world, f"ROOT\t/h/jobs\n{line}\n") == [line.split("\t")[0]]


def test_a_root_reached_through_a_link_is_compared_as_asked(world) -> None:  # type: ignore[no-untyped-def]
    out = "ROOT\t/data/jobs\n/h/jobs/assets/w\tvia\t/data/jobs/runs/a/out\n"
    assert found(world, out) == ["/h/jobs/assets/w"]


def test_links_of_its_own_and_elsewhere_do_not_count(world) -> None:  # type: ignore[no-untyped-def]
    out = (
        f"ROOT\t/h/jobs\n{RUN}/latest\tout\t{RUN}/out\n"
        "/h/jobs/assets/w\t../runs/ab\t/h/jobs/runs/ab\n"
    )
    assert found(world, out) == []


def test_no_answer_is_not_an_empty_answer(world) -> None:  # type: ignore[no-untyped-def]
    assert found(world, "", rc=255) is None
