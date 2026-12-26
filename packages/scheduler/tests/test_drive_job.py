"""Design goal: a Drive job's results are complete on Drive or the job fails. A part's marker
follows its checked files, the receipt follows every part, an earlier run's parts are kept, a
trial never lands in the product, and a spec that cannot run is refused before anything is sent.
The wrapper around it is asserted as text; no test starts a shell."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
from vibes_scheduler import drive_host, drive_spec
from vibes_scheduler.driver import driver
from vibes_scheduler.host import stage_files
from vibes_scheduler.repo import Host, Repo
from vibes_scheduler.ssh import Session
from vibes_scheduler.watch import PLAN_SENTINEL

from .conftest import FakeRemote, KeepingRemote

COLAB = Host("colab-l4", "", "/content/gpu-jobs", (), {"kind": "colab"})
BOX = Host("box", "u@box", "/srv/jobs", (), {"rclone_remote": "gdrive"})
BARE = Host("bare", "u@bare", "/srv/jobs", (), {})


def spec(over: dict[str, object] | None = None, **drive: object) -> dict[str, object]:
    base = {"reads": {"model": "models/m1"}, "writes": "scores", "run": "r1"}
    return {"name": "j", "outputs_dir": "/out", "drive": {**base, **drive}, **(over or {})}


@pytest.mark.parametrize(
    ("job", "host", "wanted"),
    [
        (spec(), COLAB, None),
        (spec(), BOX, None),
        ({"name": "plain"}, BARE, None),
        (spec(), BARE, "no Drive login"),
        (spec(writes="gdrive:scores"), BOX, "drive.writes must be a folder"),
        (spec(writes="../other"), BOX, "drive.writes must be a folder"),
        (spec(reads={"model": "/abs"}), BOX, "drive.reads.model must be"),
        (spec(reads={"m": {"from": "a/b", "only": ["core/**"], "later": True}}), BOX, None),
        (spec(reads={"m": {"from": "/abs"}}), BOX, "drive.reads.m must be"),
        (spec(reads={"m": {"from": "a", "only": "core"}}), BOX, "`only` lists the files"),
        (spec(reads={"m": {"from": "a", "lazy": True}}), BOX, "unknown field(s) lazy"),
        (spec(run="a/b"), BOX, "not a folder name"),
        (spec(color="red"), BOX, "unknown field(s) color"),
        (spec(brings=["m/metrics.json", "m/*.jsonl"]), BOX, None),
        (spec(brings="m/metrics.json"), BOX, "drive.brings lists files"),
        (spec(brings=["../x"]), BOX, "drive.brings lists files"),
        (spec({"outputs_dir": ""}), BOX, "needs `outputs_dir`"),
        (spec({"queue": {"items": "x"}}), COLAB, "both `drive` and `queue`"),
        (spec({"host": {"container": "img"}}), BOX, None),
    ],
)
def test_a_drive_spec_that_cannot_run_is_refused(job, host, wanted) -> None:  # type: ignore[no-untyped-def]
    got = drive_spec.problem(job, host)
    assert (got is None) if wanted is None else (wanted in (got or ""))


def test_a_run_owns_its_folder_and_a_trial_stays_out_of_the_product() -> None:
    assert drive_spec.destination(spec(), "full") == "scores/parts/r1"
    assert drive_spec.destination(spec(**{"as": "version"}), "full") == "scores"
    assert drive_spec.destination(spec(), "smoke", "s1") == "jobs/j/outputs/s1"


def make_repo(tmp_path: Path) -> Repo:
    (tmp_path / "scheduler.json").write_text(json.dumps({"name": "fixture", "hosts": "h.json"}))
    (tmp_path / "h.json").write_text(json.dumps({"hosts": {}}))
    return Repo.load(tmp_path)


def test_the_small_results_a_job_names_come_home_and_nothing_else(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    for named in (["m/metrics.json", "m/*.jsonl"], None):
        host = FakeRemote().reply("test -d", 1).reply("sha256sum", 0, "").reply("wc -c", 0, "")
        sess = Session(tmp_path / "state", "j", host)
        job = spec(brings=named) if named else spec()
        repo = make_repo(tmp_path)
        assert drive_spec.pull_records(sess, job, "/run", tmp_path / "home", repo) == 0
        listings = [c for c in host.calls if c.startswith("cd /out ") and "sha256sum" in c]
        assert len(listings) == (1 if named else 0)
        if named:
            assert "-path ./m/metrics.json -o -path './m/*.jsonl'" in listings[0]
            assert "-size -100M" in listings[0]
            assert "nothing came home for m/metrics.json" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("sizes", "pack"), [([1] * 51, False), ([200 * 10**6 + 1], False), ([1] * 51, True)]
)
def test_too_many_named_results_stay_on_drive_and_the_fetch_is_printed(  # type: ignore[no-untyped-def]
    tmp_path, capsys, sizes: list[int], pack: bool
) -> None:
    listing = "".join(f"{n} ./m/{i}.json\n" for i, n in enumerate(sizes)) + "9999999999 total\n"
    host = FakeRemote().reply("test -d", 1).reply("sha256sum", 0, "").reply("wc -c", 0, listing)
    host.reply("DRIVE_DEST", 0, "scores/parts/r1\n")
    sess = Session(tmp_path / "state", "j", host)
    repo = make_repo(tmp_path)
    (tmp_path / "storage").mkdir()
    (tmp_path / "storage/homes.json").write_text("{}")
    job = spec(brings=["m/*.json"], pack=pack)
    assert drive_spec.pull_records(sess, job, "/run", tmp_path / "home", repo) == 0
    assert not any("find . \\(" in c and "sha256sum" in c for c in host.calls)
    said = capsys.readouterr().out
    if pack:
        assert f"vibes_store.cache --repo {repo.root} fetch .archive/scores/parts/r1" in said
    else:
        assert "rclone copy gdrive,root_folder_id=root:projects/fixture/scores/parts/r1" in said
        assert "--include '/m/**.json'" in said


def make(tmp: Path, **extra: str) -> drive_host.Job:
    root, run = tmp / "drive", tmp / "run"
    (root / "models/m1").mkdir(parents=True, exist_ok=True)
    (root / "models/m1/w.bin").write_bytes(b"weights")
    (run / "out").mkdir(parents=True, exist_ok=True)
    reads = {"model": {"from": "models/m1", "to": str(run / "in/drive/model")}}
    return drive_host.Job(
        {
            "DRIVE_JOB_NAME": "j",
            "DRIVE_ROOT": str(root),
            "DRIVE_MOUNT": str(root),
            "DRIVE_DEST": "scores/parts/r1",
            "DRIVE_READS": json.dumps(reads),
            "DRIVE_OUTPUTS": str(run / "out"),
            "DRIVE_MARKER": "DONE",
            "DRIVE_NOT_OUTPUTS": "telemetry plan",
            "DRIVE_STATE": str(run / "drive"),
            "DRIVE_CACHE": str(tmp / "cache"),
            **extra,
        }
    )


def part(job: drive_host.Job, name: str, text: str = "x", marker: str | None = "0") -> None:
    folder = job.out / name
    folder.mkdir(parents=True)
    (folder / "r.txt").write_text(text)
    if marker is not None:
        (folder / "DONE").write_text(marker)


def dest(tmp: Path) -> Path:
    return tmp / "drive/scores/parts/r1"


def test_inputs_arrive_parts_are_filed_and_the_receipt_names_them(tmp_path) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    assert drive_host.begin(job) == 0
    assert (tmp_path / "run/in/drive/model/w.bin").read_bytes() == b"weights"
    part(job, "a/card")
    part(job, "telemetry", marker=None)  # the driver's own folder: never a result
    (job.out / "runs.jsonl").write_text("{}\n")
    assert drive_host.end(job, 0) == 0
    receipt = json.loads((dest(tmp_path) / "RECEIPT.json").read_text())
    assert list(receipt["parts"]) == ["a/card"] and receipt["inputs"] == {"model": "models/m1"}
    assert (dest(tmp_path) / "a/card/r.txt").read_text() == "x"
    assert (dest(tmp_path) / "_run/runs.jsonl").exists()
    assert not (dest(tmp_path) / "telemetry").exists()
    assert (tmp_path / "run/OUTPUTS").read_text().startswith("elsewhere: on Drive")


@pytest.mark.parametrize("drop", ["", "*.safetensors *.pt"])
def test_a_trials_weights_are_never_filed_and_its_small_files_are(tmp_path, drop) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path, DRIVE_DROP=drop)
    assert drive_host.begin(job) == 0
    part(job, "m")
    (job.out / "m/net.safetensors").write_bytes(b"0" * (2**20 + 1))
    (job.out / "m/threshold.pt").write_bytes(b"tiny")
    assert drive_host.end(job, 0) == 0
    filed = {p.name for p in (dest(tmp_path) / "m").iterdir()}
    assert filed == {"r.txt", "DONE", "threshold.pt"} | (set() if drop else {"net.safetensors"})


def test_a_failed_job_keeps_its_finished_parts_and_gets_no_receipt(tmp_path) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    drive_host.begin(job)
    part(job, "a")
    part(job, "b", marker="1")
    assert drive_host.end(job, 7) == 7
    assert (dest(tmp_path) / "a/DONE").exists() and not (dest(tmp_path) / "b").exists()
    assert not (dest(tmp_path) / "RECEIPT.json").exists()
    assert json.loads((dest(tmp_path) / "status.json").read_text())["state"] == "failed"
    assert not (tmp_path / "run/OUTPUTS").exists()  # retention still sees unproven outputs

    again = make(tmp_path / "second")  # a fresh machine, same Drive
    again.root = job.root
    again.dest = job.dest
    assert drive_host.begin(again) == 0
    assert (again.state / "done.txt").read_text() == "a\n"  # what the job may skip
    part(again, "b")
    assert drive_host.end(again, 0) == 0
    receipt = json.loads((dest(tmp_path) / "RECEIPT.json").read_text())
    assert list(receipt["parts"]) == ["a", "b"]
    assert receipt["parts"]["a"] == {"files": 2, "bytes": 2}  # filed by the earlier machine
    assert drive_host.begin(again) == 0 and (again.state / "SKIP").exists()


@pytest.mark.parametrize("marker", [None, "1"])
def test_success_with_an_unfinished_folder_is_refused(tmp_path, marker) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    drive_host.begin(job)
    part(job, "a")
    part(job, "b", marker=marker)
    with pytest.raises(drive_host.Refused, match="no finished part"):
        drive_host.end(job, 0)
    assert not (dest(tmp_path) / "RECEIPT.json").exists()


def test_a_short_copy_never_gets_its_marker(tmp_path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    drive_host.begin(job)
    part(job, "a", "whole")

    def short(local: Path, rel: str = "") -> None:
        (dest(tmp_path) / rel).mkdir(parents=True, exist_ok=True)
        (dest(tmp_path) / rel / "r.txt").write_text("who")

    monkeypatch.setattr(job.dest, "copy_in", short)
    with pytest.raises(drive_host.Refused, match="missing or short"):
        drive_host.end(job, 0)
    assert not (dest(tmp_path) / "a/DONE").exists()


def test_a_missing_input_or_an_unreachable_drive_stops_the_job(tmp_path) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    (tmp_path / "drive/models/m1/w.bin").unlink()
    with pytest.raises(drive_host.Refused, match="nothing at models/m1"):
        drive_host.begin(job)
    job = make(tmp_path / "x", DRIVE_ROOT=str(tmp_path / "gone"))
    with pytest.raises(drive_host.Refused, match="empty or missing"):
        drive_host.begin(job)


def test_staging_puts_the_wrapper_over_the_jobs_step_and_names_its_inputs(world) -> None:  # type: ignore[no-untyped-def]
    hosts = json.loads((world.repo_root / "hosts.json").read_text())
    hosts["hosts"]["box"]["rclone_remote"] = "gdrive"
    (world.repo_root / "hosts.json").write_text(json.dumps(hosts))
    remote = KeepingRemote()
    remote.reply("-exec perl")
    d = {"reads": {"model": "models/m1"}, "writes": "scores"}
    c = world.ctx(world.job(drive=d), remote=remote)
    stage_files(c, {"container": False, "build": None, "cpus": 1}, 0.2)
    sent = {cmd.split("/")[-1].strip("'"): data.decode() for cmd, data in remote.sent.items()}
    assert sent["run.sh"] == drive_spec.wrapper()
    assert "mkdir -p" in sent[drive_spec.JOB_RUN]
    assert "export DRIVE_ROOT=rclone:gdrive:projects/fixture\n" in sent["job.env"]
    assert f"export DRIVE_IN_MODEL={c.remote}/in/drive/model\n" in sent["job.env"]
    staged = {"vibes_drive.py", "vibes_drive_pack.py", "vibes_drive_inputs.py", "vibes_budget.py"}
    assert {drive_spec.HELPER, *staged} <= set(sent)


def test_runs_share_one_copy_of_an_input_and_a_changed_input_is_a_new_one(tmp_path, capsys) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    job.fetch()
    first = Path(job.reads["model"]["to"]).resolve()
    assert not os.access(first / "w.bin", os.W_OK)  # shared: no run may change it
    job.fetch()
    assert "already on this host" in capsys.readouterr().out
    (tmp_path / "drive/models/m1/w.bin").write_bytes(b"new weights")
    job.fetch()
    second = Path(job.reads["model"]["to"]).resolve()
    assert second != first and (second / "w.bin").read_bytes() == b"new weights"
    os.utime(first.parent / "used", (0, 0))  # no run has used the old one for a week
    job.fetch()
    assert not first.exists() and second.exists()


def test_a_trial_clears_its_expired_predecessors_and_nothing_else(tmp_path) -> None:  # type: ignore[no-untyped-def]
    def trial(name: str, who: str, until: str) -> Path:
        folder = tmp_path / "drive/jobs/j-smoke/outputs" / name
        folder.mkdir(parents=True)
        (folder / "r.txt").write_text("x")
        record = {"designation": "scratch", "lease": {"who": who, "until": until}}
        (folder / "asset.json").write_text(json.dumps(record))
        return folder

    old = trial("old", "vibes-scheduler", "2020-01-01")
    live = trial("live", "vibes-scheduler", "2999-01-01")
    other = trial("other", "a person", "2020-01-01")
    job = make(tmp_path, DRIVE_DEST="jobs/j-smoke/outputs/new", DRIVE_LEASE="{}")
    assert drive_host.begin(job) == 0
    assert not (old / "r.txt").exists()
    assert (live / "r.txt").exists() and (other / "r.txt").exists()


def test_a_plan_with_nothing_to_run_is_a_success_without_a_receipt(tmp_path) -> None:  # type: ignore[no-untyped-def]
    job = make(tmp_path)
    drive_host.begin(job)
    (job.out / "plan").mkdir()
    (job.out / "plan/plan.txt").write_text(PLAN_SENTINEL + "\n")
    assert drive_host.end(job, 0) == 0
    assert not (dest(tmp_path) / "RECEIPT.json").exists()


def test_in_a_container_only_the_jobs_step_runs_inside() -> None:
    text = driver("/r/runs/n", "/r", [], 1, "img:1", drive_step=drive_spec.JOB_RUN)
    line = next(x for x in text.splitlines() if "DRIVE_STEP=" in x)
    assert "env DRIVE_STEP=" in line and "export cname" in text
    assert "bash drive-run.sh" in text and text.count("bash run.sh") == 1
    assert "drive-run.sh" not in driver("/r/runs/n", "/r", [], 1, "img:1")


def test_the_wrapper_files_what_is_finished_after_a_stop_and_never_mid_part() -> None:
    text = drive_spec.wrapper()
    order = ['" begin || exit $?', '" later &', "TERM", '" watch &', "$DRIVE_STEP", "rc=$?",
             'kill "$later"', "touch",
             'wait "$watcher"', '" end "$rc"']  # fmt: skip
    at = [text.index(x) for x in order]
    assert at == sorted(at)
