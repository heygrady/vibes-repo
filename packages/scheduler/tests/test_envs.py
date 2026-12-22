"""Design goal: a job's environment is keyed by its recipe (setup script, declared inputs, uploaded
locks, platform, store path) and nothing else; the driver builds it once under a lock and skips a
`READY` one; the Drive tier restores a whole, sha-checked copy or misses (a bad copy is deleted so
the build's save replaces it) and saves only what it lacks; eviction keeps the newest two per
recipe, drops what is unused past the age or over the budget, and never one a live run holds."""

from __future__ import annotations

import fcntl
import json
import os
import shutil
import time
from pathlib import Path

import pytest
from vibes_scheduler import envs
from vibes_scheduler.driver import container_setup, driver
from vibes_scheduler.env_host import Row, evict_host, evict_tier, evictions, open_tier, scan_host
from vibes_scheduler.env_store import (
    DAY,
    MountTier,
    env_key,
    locks_digest,
    platform_tag,
    restore,
    save,
    with_image,
)

from .conftest import FakeRemote

UBUNTU = 'ID=ubuntu\nVERSION_ID="22.04"\n'
K = "0123456789abcdef"


def test_the_platform_tag_names_os_python_driver_and_arch() -> None:
    assert platform_tag(UBUNTU, (3, 12), "570.86.10, 8.9") == "ubuntu22.04-py3.12-cuda570-sm89"
    assert platform_tag(UBUNTU, (3, 12), None) == "ubuntu22.04-py3.12-cpu"
    assert platform_tag(UBUNTU, (3, 12), "Fake GPU") == "ubuntu22.04-py3.12-gpu-unknown"


def test_the_key_is_stable_and_moves_with_each_input() -> None:
    base = ("paddle18", "d1", "l1", "ubuntu22.04-py3.12-cuda570-sm89", "/content/gpu-jobs/envs")
    key = env_key(*base)
    assert key == env_key(*base) and len(key) == 16
    for i, other in enumerate(("qwen", "d2", "l2", "ubuntu22.04-py3.12-cpu", "/r/envs")):
        assert env_key(*base[:i], other, *base[i + 1 :]) != key


def test_the_recipe_digest_covers_setup_and_inputs_not_the_run(tmp_path: Path) -> None:
    (tmp_path / "setup.sh").write_text("uv sync --frozen\n")
    (tmp_path / "pins.txt").write_text("torch==2.9\n")
    first = envs.recipe_digest(tmp_path, "setup.sh", ["pins.txt"])
    assert first == envs.recipe_digest(tmp_path, "setup.sh", ["pins.txt", "pins.txt"])
    (tmp_path / "pins.txt").write_text("torch==2.10\n")
    second = envs.recipe_digest(tmp_path, "setup.sh", ["pins.txt"])
    (tmp_path / "setup.sh").write_text("uv sync --frozen --no-dev\n")
    third = envs.recipe_digest(tmp_path, "setup.sh", ["pins.txt"])
    assert len({first, second, third}) == 3


def test_the_locks_digest_reads_uploaded_locks_only(tmp_path: Path) -> None:
    (tmp_path / "code").mkdir()
    (tmp_path / "code" / "uv.lock").write_text("a\n")
    (tmp_path / "out").mkdir()
    before = locks_digest(tmp_path)
    (tmp_path / "out" / "uv.lock").write_text("ignored: an output\n")
    (tmp_path / "code" / "main.py").write_text("print()\n")
    assert locks_digest(tmp_path) == before
    (tmp_path / "code" / "uv.lock").write_text("b\n")
    assert locks_digest(tmp_path) != before


def test_the_driver_builds_once_under_a_lock_and_skips_a_ready_env() -> None:
    plan = envs.Plan("paddle18", "d" * 64, "/r/envs")
    text = envs.driver_lines(plan, "/r/runs/n")
    assert text.index("flock -x 9") < text.index('[ -f "$ENV_DIR/READY" ]') < text.index("setup.sh")
    assert "setup skipped" in text and "flock -s 9" in text and "SETUP_OK" not in text
    assert 'rm -rf "$ENV_DIR"; echo "[driver] environment build failed' in text
    assert 'export JOB_PYTHON=$py" >> job.env' in text  # the run step and a container both see it
    assert "UV_CACHE_DIR:-/r/cache/uv" in text and 'export ENV_DIR=$ENV_DIR" >> job.env' in text
    assert "restore" not in text and " save " not in text  # no tier configured: no Drive step
    tiered = envs.driver_lines(envs.Plan("p", "d", "/r/envs", tier="/drive/envs"), "/r/runs/n")
    assert tiered.index(" restore ") < tiered.index("bash setup.sh") < tiered.index(" save ")


def test_recipe_refusals(tmp_path: Path) -> None:
    (tmp_path / "lock").write_text("x")
    ok = {"environment": {"recipe": "paddle18", "inputs": ["lock"]}}
    assert envs.problem(ok, tmp_path) is None and envs.problem({}, tmp_path) is None
    bad = [
        {"environment": {"recipe": "Paddle 18"}},
        {"environment": {"recipe": "p", "private_git": True}},
        {"environment": {"recipe": "p", "inputs": ["missing.lock"]}},
        {"environment": {"inputs": ["lock"]}},
    ]
    assert all(envs.problem(job, tmp_path) for job in bad)


def test_a_recipe_beside_a_container_is_built_inside_it_and_keyed_by_the_image() -> None:
    """0.21 dropped the recipe on a container host; the images are thin bases, so the recipe is
    kept, its build runs in the image and the image reference joins the platform tag."""
    host = "ubuntu24.04-py3.12-cuda580-sm120"
    image = "localhost/fs-embed:3636350f2e02"
    assert with_image(host, None) == host
    assert with_image(host, image) == f"cuda580-sm120+{image}"  # the image owns OS and Python
    assert with_image("debian12-py3.11-cpu", image) == f"cpu+{image}"
    rebuilt = with_image(host, "localhost/fs-embed:0123456789ab")
    keys = {
        env_key("p", "d", "l", tag, "/r/envs") for tag in (host, with_image(host, image), rebuilt)
    }
    assert len(keys) == 3
    build = container_setup(image, "/r", "/r/runs/n", None, "/r/envs")
    plan = envs.Plan("embed", "d" * 64, "/r/envs", image=image)
    text = envs.driver_lines(plan, "/r/runs/n", build)
    assert f"/r/envs --image {image})" in text
    assert (
        text.index('[ -f "$ENV_DIR/READY" ]')
        < text.index(f"{image} bash -c")
        < text.index('> "$ENV_DIR/READY"')
    )
    assert "--image" not in envs.driver_lines(envs.Plan("p", "d", "/r/envs"), "/r/runs/n")


def test_a_container_run_carries_the_envs_mount_and_env_dir() -> None:
    image = "localhost/fs-embed:3636350f2e02"
    plan = envs.Plan("embed", "d" * 64, "/r/envs", image=image)
    lines = envs.driver_lines(
        plan, "/r/runs/n", container_setup(image, "/r", "/r/runs/n", None, "/r/envs")
    )
    text = driver("/r/runs/n", "/r", [], 1, image, env=lines, envs_dir="/r/envs")
    setup = next(line for line in text.splitlines() if f"{image} bash -c" in line)
    run = text[text.index('"${sample[@]}"') :]
    for cmd in (setup, run):
        assert "-e ENV_DIR " in cmd and "-e UV_PROJECT_ENVIRONMENT " in cmd and "-v /r:/r " in cmd
    assert "bash setup.sh" in setup and "setup.sh" not in run
    assert text.index("flock -s 9") < text.index('"${sample[@]}"')
    elsewhere = driver("/r/runs/n", "/r", [], 1, image, env=lines, envs_dir="/data/envs")
    assert "-v /data/envs:/data/envs " in elsewhere
    plain = driver("/r/runs/n", "/r", [], 1, image)  # no recipe: as before, setup in the run
    assert "ENV_DIR" not in plain and "bash setup.sh && " in plain


def test_a_colab_host_tiers_on_its_drive_mount(world) -> None:  # type: ignore[no-untyped-def]
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["colab"] = {"kind": "colab", "env_cache": "gdrive", "env_keep": 3}
    hosts["hosts"]["box"]["env_cache"] = "gdrive"
    hosts["hosts"]["box"]["rclone_remote"] = "gd"
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    repo = world.repo()
    job = {"setup_script": "jobs/setup.sh", "environment": {"recipe": "paddle18"}}
    plan = envs.plan_for(repo, repo.host("colab"), job)
    assert plan and plan.tier == "/content/drive/MyDrive/projects/fixture/cache/envs"
    assert plan.wait_for == "/content/drive/MyDrive" and plan.keep == 3
    assert plan.envs == "/content/gpu-jobs/envs" and plan.max_age_s == 14 * DAY
    assert envs.tier_of(repo, repo.host("box"))[0] == "rclone:gd:projects/fixture/cache/envs"
    assert envs.plan_for(repo, repo.host("box"), {"setup_script": "jobs/setup.sh"}) is None


# --- the Drive tier, with tar standing in for tar+zstd -----------------------------------------


def pack(env_dir: Path, archive: Path) -> None:
    shutil.make_archive(str(archive), "tar", env_dir.parent, env_dir.name)
    os.replace(f"{archive}.tar", archive)


def unpack(archive: Path, dest: Path) -> None:
    shutil.unpack_archive(archive, dest, "tar")


def built(envs_dir: Path, name: str) -> Path:
    env = envs_dir / name
    (env / "venv").mkdir(parents=True)
    (env / "venv" / "lib.py").write_text("x = 1\n")
    (env / "READY").write_text("recipe p\n")
    return env


def test_restore_or_build_or_save(tmp_path: Path) -> None:
    host_a, host_b, tier = tmp_path / "a", tmp_path / "b", MountTier(str(tmp_path / "drive"))
    name, plat = f"p-{K}", "ubuntu22.04-py3.12-cpu"
    host_b.mkdir()
    assert not restore(tier, host_b, name, plat, unpack)  # a miss: the job builds
    built(host_a, name)
    assert save(tier, host_a, name, plat, pack)
    assert not save(tier, host_a, name, plat, pack)  # already there: never written twice
    assert not list(host_a.glob(".save-*")) and not list((tmp_path / "drive").glob(".*tmp*"))
    assert not restore(tier, host_b, name, "ubuntu24.04-py3.12-cpu", unpack)  # another platform
    assert restore(tier, host_b, name, plat, unpack)
    assert (host_b / name / "venv" / "lib.py").read_text() == "x = 1\n"
    assert not list(host_b.glob(".restore-*"))


def test_a_sha_mismatch_deletes_the_copy_and_rebuilds(tmp_path: Path) -> None:
    host_a, host_b, drive = tmp_path / "a", tmp_path / "b", tmp_path / "drive"
    tier, name, plat = MountTier(str(drive)), f"p-{K}", "cpu"
    built(host_a, name)
    host_b.mkdir()
    save(tier, host_a, name, plat, pack)
    with (drive / f"{name}.tar.zst").open("ab") as f:
        f.write(b"corrupt")
    assert not restore(tier, host_b, name, plat, unpack)
    assert not (drive / f"{name}.json").exists() and not (host_b / name).exists()
    assert save(tier, host_a, name, plat, pack)  # the build's save replaces it


def test_no_mount_is_said_after_a_bounded_wait(tmp_path: Path, capsys) -> None:  # type: ignore[no-untyped-def]
    waits: list[float] = []
    assert open_tier(str(tmp_path / "x"), str(tmp_path / "mnt"), 12, waits.append) is None
    assert sum(waits) >= 12 and "Drive is not mounted" in capsys.readouterr().out
    (tmp_path / "mnt").mkdir()
    assert open_tier(str(tmp_path / "x"), str(tmp_path / "mnt"), 12, waits.append) is not None


# --- eviction -----------------------------------------------------------------------------------


def test_eviction_keeps_two_per_recipe_drops_the_idle_and_spares_the_used() -> None:
    now = 100 * DAY
    rows = [
        Row(f"a-{'1' * 16}", now - 1 * DAY),
        Row(f"a-{'2' * 16}", now - 2 * DAY),
        Row(f"a-{'3' * 16}", now - 3 * DAY),  # third newest of a
        Row(f"a-{'4' * 16}", now - 4 * DAY, in_use=True),  # a run holds it
        Row(f"b-{'1' * 16}", now - 20 * DAY),  # newest of b, idle past 14 days
        Row(f"c-{'1' * 16}", now, whole=False),  # a build that died
    ]
    gone = dict(evictions(rows, 2, 14 * DAY, now))
    assert set(gone) == {f"a-{'3' * 16}", f"b-{'1' * 16}", f"c-{'1' * 16}"}
    assert "newest 2" in gone[f"a-{'3' * 16}"] and "20 days" in gone[f"b-{'1' * 16}"]


def test_the_tier_budget_drops_the_least_recently_used() -> None:
    now, gib = 100 * DAY, 2**30
    rows = [Row(f"{r}-{K}", now - i * DAY, 10 * gib) for i, r in enumerate("abcd")]
    rows[3] = Row(f"d-{K}", now - 9 * DAY, 10 * gib, in_use=True)
    gone = evictions(rows, 2, 14 * DAY, now, 25 * gib)
    assert [n for n, _ in gone] == [f"b-{K}", f"c-{K}"]  # the oldest two; d is in use


def test_host_eviction_spares_held_and_referenced_envs_and_honours_dry_run(tmp_path: Path) -> None:
    store, runs = tmp_path / "envs", tmp_path / "runs"
    old = time.time() - 30 * DAY
    names = [f"r-{c * 16}" for c in "123"]
    for name in names:
        built(store, name)
        (store / f"{name}.last_used").touch()
        os.utime(store / f"{name}.last_used", (old, old))
    (runs / "live").mkdir(parents=True)  # a run with no DONE names r-2
    (runs / "live" / "job.env").write_text(f"export ENV_DIR={store}/{names[1]}\n")
    (runs / "over").mkdir()  # a finished run's reference does not count
    (runs / "over" / "job.env").write_text(f"export ENV_DIR={store}/{names[0]}\n")
    (runs / "over" / "DONE").write_text("0\n")
    with (store / f"{names[2]}.lock").open("a") as held:
        fcntl.flock(held, fcntl.LOCK_SH)  # a running job holds r-3 shared
        assert [r.name for r in scan_host(store, runs) if r.in_use] == names[1:]
        evict_host(store, runs, 2, 14 * DAY, dry_run=True)
        assert all((store / n).exists() for n in names)
        evict_host(store, runs, 2, 14 * DAY, dry_run=False)
    assert not (store / names[0]).exists() and not (store / f"{names[0]}.last_used").exists()
    assert (store / names[1]).exists() and (store / names[2]).exists()


def test_tier_eviction_protects_the_current_env(tmp_path: Path) -> None:
    host, drive = tmp_path / "h", tmp_path / "drive"
    tier = MountTier(str(drive))
    for c in "12":
        built(host, f"r-{c * 16}")
        save(tier, host, f"r-{c * 16}", "cpu", pack)
    for meta in drive.glob("*.json"):  # both idle past the age
        meta.write_text(meta.read_text().replace('"last_used": ', '"last_used": 1, "x": '))
    evict_tier(tier, 2, 14 * DAY, None, f"r-{'2' * 16}", dry_run=True)
    assert len(list(drive.glob("*.json"))) == 2
    evict_tier(tier, 2, 14 * DAY, None, f"r-{'2' * 16}", dry_run=False)
    assert sorted(p.name for p in drive.iterdir()) == [
        f"r-{'2' * 16}.json",
        f"r-{'2' * 16}.tar.zst",
    ]


def test_clean_envs_stages_the_helper_and_runs_the_keep_rule(world, capsys) -> None:  # type: ignore[no-untyped-def]
    host = FakeRemote().reply("evict-host", 0, "[env] 0 environment(s) would be removed\n")
    assert envs.clean_envs(world.repo(), remote=host, dry_run=True) == 0
    sent = [c for c in host.calls if c.startswith("mkdir -p")]
    assert any("vibes_env_store.py" in c for c in sent) and any(envs.HELPER in c for c in sent)
    assert any("vibes_drive.py" in c for c in sent)  # vibes_store.drive, staged beside them
    run = [c for c in host.calls if "evict-host" in c][0]
    assert "--keep 2 --max-age-s 1209600" in run and "--dry-run" in run
    assert "would be removed" in capsys.readouterr().out
    assert not any("evict-tier" in c for c in host.calls)  # the box has no Drive tier


@pytest.mark.parametrize("bad", ["{", '{"name": "x"}'])
def test_an_unreadable_tier_record_is_a_miss(tmp_path: Path, bad: str) -> None:
    (tmp_path / "drive").mkdir()
    (tmp_path / "drive" / f"p-{K}.json").write_text(bad)
    assert not restore(MountTier(str(tmp_path / "drive")), tmp_path, f"p-{K}", "cpu", unpack)


def test_a_root_vm_without_zstd_gets_it_from_apt(monkeypatch) -> None:
    from vibes_scheduler import env_host

    have = {"apt-get": "/usr/bin/apt-get"}
    monkeypatch.setattr(env_host.shutil, "which", lambda name: have.get(name))
    monkeypatch.setattr(env_host.os, "geteuid", lambda: 0)
    calls = []

    def fake_run(cmd, **_kw):
        calls.append(cmd)
        have["zstd"] = "/usr/bin/zstd"

    assert env_host.ensure_zstd(fake_run) is True
    assert calls == [["apt-get", "install", "-y", "-qq", "zstd"]]
    del have["zstd"]
    monkeypatch.setattr(env_host.os, "geteuid", lambda: 1000)
    assert env_host.ensure_zstd(fake_run) is False  # no root: no install, the tier is skipped
