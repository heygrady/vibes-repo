"""Rent a RunPod pod for one run and give it back (docs/runpod.md).

`ready` reuses the pod already booked for the host or books one, and `settle` ends it after the
run. Booking spends money, so it happens only with this run's own `--book PRICE`, never from a
file. Three things end a pod: `settle`, the guard on the pod (pod_host.py) when nothing has run
for a while, and RunPod itself at the rental limit sent with the booking.
"""

from __future__ import annotations

import math
import subprocess
import time
import uuid
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from . import (
    detached,
    drive_host,
    leftovers,
    matching,
    pod_entry,
    pod_host,
    processes,
    runpod_api,
    trust,
)
from .collect import host_exit
from .follow import SESSION_LOST, Watchdog
from .host import Ctx, preflight
from .log import die, say
from .pod_entry import SETUP_H, Entry
from .runpod_api import ApiError
from .ssh import Remote

if TYPE_CHECKING:
    from .repo import Host, Repo

BOOT_MIN = 15
POLL_S = 10
END_TRIES = 6
DISK_USD_GIB_HOUR = 0.10 / 730  # container disk, $0.10 a GB a month (docs.runpod.io/pods/pricing)
STARTING = ("PROVISIONING", "STARTING")
CONSOLE = "https://console.runpod.io/pods"


def pod_name(repo: Repo, host_name: str) -> str:
    return f"vs-{repo.label}-{host_name}".lower()


def _clock(at: float) -> str:
    return time.strftime("%H:%M", time.localtime(at))


def _hours(record: dict[str, Any]) -> float:
    return max(0.0, time.time() - float(record.get("booked_at") or time.time())) / 3600


# --- the price ----------------------------------------------------------------------------------


def price_now(e: Entry) -> tuple[float, str]:
    """(dollars an hour, stock), read from RunPod's catalog this moment."""
    card = runpod_api.api.card(e.gpu, e.cloud)
    price = float((card.get("price") or {}).get(e.cloud) or 0)
    if not card.get(e.cloud) or price <= 0:  # the price is a placeholder there
        die(f"RunPod does not rent a {e.gpu} in the {e.cloud} cloud")
    return price, str(card.get("availability") or "not said")


def offer(e: Entry, price: float, stock: str) -> str:
    whole = price + e.disk_gib * DISK_USD_GIB_HOUR
    return (
        f"RunPod's price now: {e.gpu}, {e.cloud} cloud, ${price:.2f} an hour (stock: {stock}), "
        f"plus {e.disk_gib} GB of disk, about ${e.disk_gib * DISK_USD_GIB_HOUR:.2f} an hour. "
        f"The rental is at most {e.max_rental_hours:g} h, so at most "
        f"${whole * e.max_rental_hours:.2f}"
    )


def agree(e: Entry, book: float | None, host_name: str) -> float:
    """The live price, when this run's `--book` and the entry's limit both allow it."""
    price, stock = price_now(e)
    say(offer(e, price, stock))
    if price > e.max_usd_per_hour:
        die(f"nothing booked: ${price:.2f} is over {host_name}'s max_usd_per_hour, "
            f"${e.max_usd_per_hour:.2f}")  # fmt: skip
    if book is None:
        die(
            "nothing booked: renting spends money and needs a yes for each booking. Run the same "
            f"command with `--book {math.ceil(price * 100) / 100:.2f}`"
        )
    if price > book:
        die(f"nothing booked: ${price:.2f} an hour is over the ${book:.2f} that --book agrees to")
    return price


# --- booking ------------------------------------------------------------------------------------


def request(name: str, e: Entry, stop_at: float) -> dict[str, Any]:
    gpu: dict[str, Any] = {"id": e.gpu, "count": 1, "minCudaVersion": e.min_cuda}
    if e.ram_gib:
        gpu["minRamPerGpu"] = int(e.ram_gib)
    if e.cpus:
        gpu["minVcpuCountPerGpu"] = int(e.cpus)
    return {
        "name": name,
        "image": e.image,
        "cloud": e.cloud.upper(),
        "gpu": gpu,
        "disk": e.disk_gib,  # container disk alone: a stopped pod then costs nothing
        "ports": ["22/tcp"],
        "startSsh": True,  # the account's registered public keys, never a key of ours
        "stopAt": datetime.fromtimestamp(stop_at, UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "restarts": {"policy": "NEVER"},
    }


def _create(body: dict[str, Any], once: str) -> dict[str, Any]:
    """A lost answer is asked for again with the same key, which returns the same pod."""
    for left in (2, 1, 0):
        try:
            return runpod_api.api.create(body, once)
        except ApiError as e:
            if left == 0 or 0 < e.status < 500:
                raise
            time.sleep(POLL_S)
    raise AssertionError("unreachable")


def _strays(c: Ctx) -> list[dict[str, Any]]:
    """Pods with this host's name that no record here knows."""
    known = pod_entry.load(c.repo.state, c.host).get("id")
    name = pod_name(c.repo, c.host)
    return [p for p in runpod_api.api.pods() if p.get("name") == name and p.get("id") != known]


def book_pod(c: Ctx, e: Entry, price: float) -> dict[str, Any]:
    name, now = pod_name(c.repo, c.host), time.time()
    if strays := _strays(c):
        die(f"RunPod already has a pod named {name} ({strays[0]['id']}) that is not recorded here: "
            f"`vibes-scheduler pod end --host {c.host}` ends it")  # fmt: skip
    record: dict[str, Any] = {
        "name": name, "once": uuid.uuid4().hex, "job": c.name, "usd_per_hour": price,
        "booked_at": now, "stop_at": now + e.max_rental_hours * 3600,
    }  # fmt: skip
    if not pod_entry.claim(c.repo.state, c.host, record):
        die(f"another run is booking {c.host} now: see `vibes-scheduler pod status`")
    try:
        pod = _create(request(name, e, record["stop_at"]), record["once"])
    except ApiError as err:
        if 0 < err.status < 500:  # refused: nothing was made
            pod_entry.forget(c.repo.state, c.host)
            die(f"nothing booked: {err}")
        die(f"{err}: a pod may exist, `vibes-scheduler pod status --host {c.host}` looks")
    record |= {"id": pod["id"], "usd_per_hour": float(pod.get("cost") or price)}
    pod_entry.save(c.repo.state, c.host, record)
    say(f"booked pod {record['id']} at ${record['usd_per_hour']:.2f} an hour; "
        f"RunPod stops it at {_clock(record['stop_at'])} at the latest")  # fmt: skip
    return record


def _await_ssh(c: Ctx, record: dict[str, Any]) -> None:
    """Wait for the address and an answer, then point this run at the pod."""
    end = time.time() + BOOT_MIN * 60
    while time.time() < end:
        pod = runpod_api.api.pod(record["id"])
        if pod is None or pod["status"] not in (*STARTING, "RUNNING"):
            die(f"pod {record['id']} did not start: {pod['status'] if pod else 'it is gone'}")
        at = (pod.get("ssh") or {}).get("direct")
        if pod["status"] == "RUNNING" and at:
            _point(c, record, at)
            if c.sess.remote.run("echo up", 20)[0] == 0:
                return
        time.sleep(POLL_S)
    die(f"pod {record['id']} did not answer over ssh within {BOOT_MIN} min: is a public key "
        "registered on the RunPod account, and does the image run an ssh server?")  # fmt: skip


def _point(c: Ctx, record: dict[str, Any], at: dict[str, Any]) -> None:
    ssh = {"user": at["username"], "host": at["host"], "port": int(at["port"])}
    if record.get("ssh") != ssh:
        record["ssh"] = ssh
        pod_entry.save(c.repo.state, c.host, record)
        if type(c.sess.remote) is Remote:  # an address used before: another pod's old host key
            forget = ["ssh-keygen", "-R", f"[{ssh['host']}]:{ssh['port']}"]
            processes.runner.run(forget, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    c.conf = c.repo.host(c.host)
    c.sess.data["ssh_target"] = c.conf.ssh
    if type(c.sess.remote) is Remote:
        c.sess.remote = c.conf.remote()


def ready(c: Ctx, book: float | None, skip_ladder: str | None = None, again: bool = False) -> None:
    """A pod this run can use: the one already up, or a new one the caller agreed to pay for.
    Everything the files can refuse is refused before the price is even asked. AGAIN: a finished
    job is to run once more (`--rerun`, `--resume`)."""
    matching.gate(c)
    e = pod_entry.entry(c.conf.raw)
    hours = float(c.job.get("max_hours", 12))
    try:
        record = _reusable(c)
        if record:
            say(f"reusing pod {record['id']} (${record['usd_per_hour']:.2f} an hour, until "
                f"{_clock(record['stop_at'])}); nothing new is booked")  # fmt: skip
            _await_ssh(c, record)
            if c.slurm_state() or (host_exit(c) is not None and not again):
                return  # its own job runs or ran there: follow it, or bring its results home
            left = (float(record["stop_at"]) - time.time()) / 3600
            if hours + SETUP_H > left:
                die(f"{c.host}'s pod has {left:.1f} h left and {c.name} may take {hours:g}: "
                    f"`vibes-scheduler pod end --host {c.host}`, then book again")  # fmt: skip
        else:
            preflight(c, connected=False)
            trust.gate(c, skip_ladder)
            if left := leftovers.left_by_another(c.repo.root, c.written):
                die(f"nothing booked: {c.name} reads {', '.join(left)}, which another job left on "
                    "another host, so it would stop on a new pod: give it an asset or a `drive` "
                    'read (docs/portable-jobs.md, "Data another job left")')  # fmt: skip
            record = book_pod(c, e, agree(e, book, c.host))
            try:
                if record["usd_per_hour"] > e.max_usd_per_hour:
                    die(f"the pod costs ${record['usd_per_hour']:.2f} an hour, over the limit")
                _await_ssh(c, record)
                pod_host.prepare(c)
                pod_host.await_login(c)
            except BaseException:  # a refusal, a lost call or Ctrl-C: no job ever started on it
                end(c.repo, c.host)
                raise
            return
        pod_host.prepare(c)
        pod_host.await_login(c)
    except ApiError as err:
        die(str(err))


def _reusable(c: Ctx) -> dict[str, Any]:
    """The record of the pod that is up for this host; one that stopped is cleared away."""
    record = pod_entry.load(c.repo.state, c.host)
    if not record:
        return {}
    if not record.get("id"):
        die(f"a booking for {c.host} was cut short: `vibes-scheduler pod status --host {c.host}`, "
            "then `pod end`")  # fmt: skip
    pod = runpod_api.api.pod(record["id"])
    if pod and pod["status"] in (*STARTING, "RUNNING"):
        return record
    say(f"the pod booked before, {record['id']}, is {pod['status'] if pod else 'gone'}")
    if not end(c.repo, c.host):
        die("it could not be cleared away; nothing booked")
    return {}


# --- giving it back -----------------------------------------------------------------------------


def end(repo: Repo, host_name: str) -> bool:
    """End the recorded pod for good and read back until RunPod no longer has it."""
    record = pod_entry.load(repo.state, host_name)
    if not record.get("id"):
        return True
    why = ""
    for _ in range(END_TRIES):
        try:
            runpod_api.api.delete(record["id"])
            pod = runpod_api.api.pod(record["id"])
            if pod is None or pod["status"] == "TERMINATED":
                hours = _hours(record)
                say(f"ended pod {record['id']} after {hours:.1f} h, about "
                    f"${hours * float(record['usd_per_hour']):.2f}")  # fmt: skip
                pod_entry.forget(repo.state, host_name)
                return True
            why = f"it is still {pod['status']}"
        except ApiError as e:
            why = str(e)
        time.sleep(POLL_S)
    say(f"WARNING: pod {record['id']} could not be ended ({why}) and still costs "
        f"${float(record['usd_per_hour']):.2f} an hour: end it at {CONSOLE}")  # fmt: skip
    return False


def _unproven(c: Ctx, code: int | None) -> bool:
    """The job ended but its results may be only on the pod: it did its work and the check or the
    filing failed, or it died without a word."""
    if not code:
        return False
    return host_exit(c) in (0, None, drive_host.NOT_FILED)


def settle(c: Ctx, code: int | None, keep: bool = False) -> bool:
    """After a run (CODE None: it was refused or broke off): end the pod, unless something still
    runs on it, `--keep-session` asks for it, or its results are not proven to be elsewhere.
    False when the pod should have ended and did not."""
    record = pod_entry.load(c.repo.state, c.host)
    if not record.get("id"):
        return True
    if code == SESSION_LOST:
        say(f"pod {record['id']} is gone: what it had not filed on Drive is lost")
        return end(c.repo, c.host)
    live = detached.live_runs(c)
    if live is None:
        why = "it does not answer, so a job may be running"
    elif live:
        why = f"{', '.join(live)} is running on it"
    elif _unproven(c, code):
        why = (
            f"WARNING: {c.name}'s results are NOT proven to be off this pod, and they go with it. "
            "`pull` with the same arguments tries again and then ends it"
        )
    elif keep:
        why = "--keep-session"
    else:
        return end(c.repo, c.host)
    say(
        f"pod {record['id']} stays up at ${float(record['usd_per_hour']):.2f} an hour: {why}. It "
        f"ends itself {pod_host.IDLE_MIN} min after its last job, at the latest at "
        f"{_clock(record['stop_at'])}; `vibes-scheduler pod end --host {c.host}` ends it now"
    )
    return True


class PodWatch(Watchdog):
    """Tells a follower that cannot reach the pod whether RunPod still has it."""

    def __init__(self, c: Ctx) -> None:
        self.pod_id = pod_entry.load(c.repo.state, c.host).get("id")

    def lost(self) -> bool:
        try:
            pod = runpod_api.api.pod(self.pod_id) if self.pod_id else None
        except ApiError:
            return False
        return pod is None or pod["status"] not in (*STARTING, "RUNNING")


# --- `pod status` and `pod end` -----------------------------------------------------------------


def booked(repo: Repo, host_name: str) -> bool:
    """A pod with an address is on record for this host."""
    return bool(pod_entry.load(repo.state, host_name).get("ssh"))


def describe(repo: Repo, conf: Host) -> str:
    """What the record here says about this host's pod, without asking RunPod."""
    record = pod_entry.load(repo.state, conf.name)
    if not record.get("id"):
        return f"{conf.name}: no pod is booked"
    return (
        f"{conf.name}: pod {record['id']}, ${float(record['usd_per_hour']):.2f} an hour, "
        f"{_hours(record):.1f} h so far, until {_clock(record['stop_at'])} (booked for "
        f"{record['job']})"
    )


def _named(repo: Repo, conf: Host) -> list[dict[str, Any]]:
    name = pod_name(repo, conf.name)
    return [p for p in runpod_api.api.pods() if p.get("name") == name]


def status(repo: Repo, conf: Host) -> int:
    """RunPod's own list beside the record here: a pod nobody recorded still costs money."""
    print(describe(repo, conf))
    try:
        found = _named(repo, conf)
    except ApiError as e:
        die(str(e))
    for p in found:
        print(f"  RunPod has {p['id']}: {p['status']}, ${float(p['cost']):.2f} an hour while it "
              f"runs, stops at {p.get('stopAt') or 'no time set'}")  # fmt: skip
    if not found:
        print("  RunPod has no pod of this name")
    return 0


def end_command(repo: Repo, conf: Host, force: bool = False) -> int:
    """`pod end`: every pod this host's name was given, refused while a job runs on it."""
    try:
        found = _named(repo, conf)
        record = pod_entry.load(repo.state, conf.name)
        if record.get("id") and not force:
            rc, out = conf.remote().run(detached.live_runs_script(conf.root), 30)
            if rc == 0 and (live := out.split("live ")[1:]):
                die(f"{', '.join(n.strip() for n in live)} is running on it: `stop` it first, or "
                    "pass --force to lose what it has not filed")  # fmt: skip
        ok = end(repo, conf.name)
        for p in found:
            if p["id"] != record.get("id"):
                pod_entry.save(repo.state, conf.name, {
                    "id": p["id"], "usd_per_hour": p["cost"], "stop_at": time.time(),
                    "booked_at": datetime.fromisoformat(p["createdAt"]).timestamp(), "job": "?",
                })  # fmt: skip
                ok = end(repo, conf.name) and ok
        if ok:
            pod_entry.forget(repo.state, conf.name)  # a booking that was cut short leaves no id
    except ApiError as e:
        die(str(e))
    print(f"{conf.name}: no pod left" if ok else f"{conf.name}: a pod is still there")
    return 0 if ok else 1
