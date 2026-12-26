"""Design goal: `host rm` (and the storage doctor's fix) deletes a host folder only inside the
repo's folders, never one something under the host root links into, and with `--replica-of` only
when rsync finds no file that exists only on the host; each deletion is a dated line in the
host's cleanup log, a dry run deletes nothing, and links broken by the pass are warned about."""

from __future__ import annotations

from pathlib import Path

import pytest
from vibes_scheduler.links import blocked, inbound
from vibes_scheduler.safe_delete import Target, host_rm, refusal, safe_delete
from vibes_scheduler.ssh import Session

from .conftest import FakeRemote


def sess(world, host: FakeRemote) -> Session:  # type: ignore[no-untyped-def]
    return Session(world.repo_root / ".local" / "state", "t", host)


def a_host(links: str = "", broken: list[str] | None = None) -> FakeRemote:
    calls = {"n": 0}

    def broken_now() -> str:  # nothing broken before the pass, `broken` after it
        calls["n"] += 1
        return "" if calls["n"] == 1 else "\n".join(broken or [])

    return (
        FakeRemote()
        .reply("-type l -exec", 0, links)
        .reply("-name HOLD", 0, "")
        .reply("du -sk", 0, "")
        .reply("! -type d", 0, "freed 512\n")
        .reply("-xtype l", 0, broken_now)
        .reply("rm -rf", 0, "")
    )


def test_paths_outside_the_repo_or_odd_are_refused(world) -> None:  # type: ignore[no-untyped-def]
    conf = world.repo().host()
    root = str(world.host_root)
    assert refusal(conf, f"{root}/shared/x") is None
    assert "outside" in (refusal(conf, "/home/other/x") or "")
    assert "itself" in (refusal(conf, root) or "")
    assert refusal(conf, f"{root}/a/../../etc") is not None
    assert refusal(conf, f"{root}/a b") is not None
    assert refusal(conf, "shared/x") is not None  # relative: resolve() first


def test_inbound_links_count_from_outside_only() -> None:
    links = [("/r/runs/a/out", "/r/shared/x/f"), ("/r/shared/x/self", "/r/shared/x/g"),
             ("/r/other", "/r/shared/xy")]  # fmt: skip
    assert inbound(links, "/r/shared/x") == ["/r/runs/a/out"]


def test_folders_deleted_together_do_not_hold_each_other() -> None:
    old, new, base = "/r/build-1", "/r/build-2", "/r/base"
    links = [(f"{new}/route", f"{old}/route"), (f"{old}/table", f"{base}/table")]
    assert blocked(links, [old]) == {old: [f"{new}/route"]}
    assert blocked(links, [new, old, base]) == {}
    # one that stays keeps what it links to
    links.append(("/r/live/product", f"{new}/product"))
    assert set(blocked(links, [new, old, base])) == {new, old, base}


def test_a_linked_folder_is_refused_and_a_free_one_logged(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root = world.host_root
    host = a_host(links=f"{root}/runs/a/out\t../../shared/release\n", broken=[f"{root}/z"])
    host.reply("du -sk", 0, f"4\t{root}/shared/release\n8\t{root}/shared/old\n")
    rc = host_rm(sess(world, host), world.repo().host(), ["shared/release", "shared/old"], why="t")
    out = capsys.readouterr().out
    assert rc == 1 and "a product lives here" in out and f"{root}/runs/a/out" in out
    deleted = [c for c in host.calls if "rm -rf" in c]
    assert len(deleted) == 1 and f"{root}/shared/old" in deleted[0]
    assert f"{root}/shared/release" not in deleted[0]
    assert f">> {root}/cleanup-" in deleted[0] and "by vibes-scheduler host rm: t" in deleted[0]
    assert "1 new broken link(s)" in out


def test_a_dry_run_deletes_nothing(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = a_host()
    target = Target(f"{world.host_root}/shared/old", "t", 1024)
    assert safe_delete(sess(world, host), world.repo().host(), [target], dry_run=True) == (1, 0)
    assert not any("rm -rf" in c for c in host.calls) and "would remove" in capsys.readouterr().out


@pytest.mark.parametrize(("listed", "gone"), [("", True), ("sub/\nsub/only-here.txt\n", False)])
def test_a_replica_must_hold_every_file(
    world, runner, tmp_path: Path, listed: str, gone: bool
) -> None:  # type: ignore[no-untyped-def]
    local = tmp_path / "local-copy"
    local.mkdir()
    rsync = runner(lambda argv, **_kw: (0, listed))
    host = a_host()
    host.reply("du -sk", 0, f"4\t{world.host_root}/shared/old\n")
    rc = host_rm(sess(world, host), world.repo().host(), ["shared/old"], replica_of=local)
    argv = rsync.calls[0]
    assert argv[:4] == ["rsync", "-rn", "--ignore-existing", "--out-format=%n"]
    assert argv[-2:] == [f"user@box:{world.host_root}/shared/old/", f"{local}/"]
    assert (rc == 0) is gone and any("rm -rf" in c for c in host.calls) is gone


def test_colab_has_nothing_to_delete(world) -> None:  # type: ignore[no-untyped-def]
    import json

    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["vm"] = {"kind": "colab", "gpu": "L4"}
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    with pytest.raises(SystemExit):
        safe_delete(sess(world, FakeRemote()), world.repo().host("vm"), [Target("/x", "t", 1)])


def test_read_only_folders_go_and_what_stays_is_not_counted(world, capsys) -> None:  # type: ignore[no-untyped-def]
    root = world.host_root
    host = a_host().reply("rm -rf", 0, f"FAILED {root}/shared/old\n")
    host.reply("du -sk", 0, f"4\t{root}/shared/old\n4\t{root}/shared/new\n")
    conf = world.repo().host()
    done = safe_delete(
        sess(world, host), conf, [Target(f"{root}/shared/{n}", "t") for n in ("old", "new")]
    )
    said = capsys.readouterr().out
    assert done == (1, 1)
    assert "1 folder(s) removed" in said and "1 left (see above)" in said
    script = next(c for c in host.calls if "rm -rf" in c)
    assert "chmod u+rwx" in script
