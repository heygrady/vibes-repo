"""Google Colab backend for `vibes-scheduler`, over `google-colab-cli` (`colab`).

A host entry with `"kind": "colab"` runs the same job specs, uploads, `private_git` builds,
verified pulls and trust ladder as a Slurm host, using `colab ssh --proxy-mode` as OpenSSH's
`ProxyCommand`. Because Colab VMs have no Slurm and burn Compute Units while idle, the driver
launches detached (`nohup ... & echo $! > PID`), state polls `kill -0`, and `run` stops the
session automatically once outputs are pulled (unless `auto_stop: false`). The detached process
control is shared with `ssh` hosts and lives in detached.py.
"""

from __future__ import annotations

import hashlib
import re
import shlex
import subprocess
import time

from . import processes
from .detached import launch_detached as launch_detached  # moved: re-exported for callers
from .detached import process_ended as process_ended
from .detached import process_state as process_state
from .log import die, say
from .ssh import SSH_OPTIONS, Remote

COLAB_SSH_OPTIONS = (
    *SSH_OPTIONS,
    "-o", "StrictHostKeyChecking=no",
    "-o", "UserKnownHostsFile=/dev/null",
)  # fmt: skip

DEFAULT_PROVISION_TIMEOUT_S = 90.0
DEFAULT_PROVISION_RETRY_S = 30.0


def session_name(repo_label: str, host_name: str, job_name: str | None = None) -> str:
    """Deterministic, CLI-safe Colab session name for one host (shared across runs on that host
    when `job_name` is omitted, so chained runs reuse the same GPU)."""
    raw = (
        f"vs-{repo_label}-{host_name}-{job_name}".lower()
        if job_name
        else f"vs-{repo_label}-{host_name}".lower()
    )
    slug = re.sub(r"[^a-z0-9-]+", "-", raw).strip("-")
    if len(slug) <= 48:
        return slug
    digest = hashlib.sha256(raw.encode()).hexdigest()[:8]
    return f"{slug[:39].rstrip('-')}-{digest}"


def control_path(session: str) -> str:
    """Short Unix socket path for OpenSSH ControlMaster multiplexing of one Colab session."""
    return f"/tmp/vscolab-{hashlib.sha256(session.encode()).hexdigest()[:12]}"


def close_control(session: str) -> None:
    """Close any persistent OpenSSH ControlMaster socket for `session`."""
    try:
        processes.runner.run(
            ["ssh", "-O", "exit", "-S", control_path(session), "root@colab"],
            capture_output=True,
            text=True,
            timeout=10,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        pass


class ColabRemote(Remote):
    """A Colab runtime reached through OpenSSH using `colab ssh --proxy-mode`.

    Uses OpenSSH `ControlMaster=auto` so all staging, upload, poll and pull calls share one
    WebSocket tunnel instead of tripping Colab's single-SSH-session HTTP 429 limit.
    """

    max_streams = 1  # Colab allows one concurrent SSH session per runtime (HTTP 429 otherwise)

    def __init__(self, session: str, colab_bin: str = "colab") -> None:
        super().__init__("root@colab", COLAB_SSH_OPTIONS)
        self.session = session
        self.colab_bin = colab_bin

    def argv(self, command: str | None = None, *, forward_agent: bool = False) -> list[str]:
        proxy = f"{self.colab_bin} ssh --proxy-mode -s {shlex.quote(self.session)}"
        if forward_agent:
            mux = ["-o", "ControlMaster=no", "-A"]
        else:
            mux = [
                "-o",
                "ControlMaster=auto",
                "-o",
                "ControlPersist=120",
                "-o",
                f"ControlPath={control_path(self.session)}",
            ]
        head = ["ssh", *self.options, *mux, "-o", f"ProxyCommand={proxy}", self.target]
        return head + ([command] if command is not None else [])

    def run(
        self, command: str, timeout: float = 60, *, forward_agent: bool = False
    ) -> tuple[int, str]:
        if forward_agent:
            close_control(self.session)
        return super().run(command, timeout, forward_agent=forward_agent)


def session_exists(session: str, colab_bin: str = "colab") -> bool:
    """True when `colab status -s <session>` reports a live runtime."""
    try:
        out = processes.runner.run(
            [colab_bin, "status", "-s", session],
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False
    return out.returncode == 0


SESSION_LINE = re.compile(r"^\[([^\]]+)\].*\| *Hardware: *([^|\n]*).*$", re.MULTILINE)


def live_sessions(colab_bin: str = "colab") -> dict[str, tuple[str, str]]:
    """The account's live sessions by name: the hardware (`L4`, `CPU`) and the whole
    `colab sessions` line. Empty when the list cannot be read."""
    try:
        out = processes.runner.run(
            [colab_bin, "sessions"], capture_output=True, text=True, timeout=30
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return {}
    if out.returncode != 0:
        return {}
    return {m[1]: (m[2].strip(), m[0].strip()) for m in SESSION_LINE.finditer(out.stdout or "")}


def refuse_second_session(session: str, colab_bin: str = "colab") -> None:
    """Colab allows the account one session at a time, across repos. Retrying beside a live one
    never works while it lives, and takes its slot the moment its queue changes machines."""
    others = [line for name, (_, line) in live_sessions(colab_bin).items() if name != session]
    if others:
        die(
            f"Colab session {session} not started: the account runs one session at a time and "
            f"another is live: {'; '.join(others)}. Wait until its owner's whole queue is done "
            "(its name says the repo; read that repo's daily log), then run this again"
        )


def _accelerator_candidates(
    gpu: str | None, tpu: str | None, fallback_gpus: tuple[str, ...]
) -> list[tuple[str | None, str | None]]:
    if tpu:
        return [(None, tpu)]
    if not gpu:
        return [(None, None)]
    seen: list[str] = []
    for item in (gpu, *fallback_gpus):
        if item and item not in seen:
            seen.append(item)
    return [(g, None) for g in seen]


def ensure_session(
    session: str,
    *,
    gpu: str | None = None,
    tpu: str | None = None,
    high_mem: bool = False,
    fallback_gpus: tuple[str, ...] = (),
    timeout: float = DEFAULT_PROVISION_TIMEOUT_S,
    retry_interval: float = DEFAULT_PROVISION_RETRY_S,
    colab_bin: str = "colab",
) -> str:
    """Reuse a live Colab session or provision a fresh one, retrying allocation errors until
    `timeout` expires (then trying `fallback_gpus`, if any). Refused while the account has another
    session live (`refuse_second_session`)."""
    if session_exists(session, colab_bin):
        if gpu and live_sessions(colab_bin).get(session, ("", ""))[0] == "CPU":
            die(
                f"Colab session {session} is a CPU machine and the host asks for {gpu} (an ssh to "
                f"a stopped session makes one): `colab stop -s {session}`, then run this again"
            )
        say(f"reusing live Colab session {session}")
        return session
    candidates = _accelerator_candidates(gpu, tpu, fallback_gpus)
    last_err = ""
    for cand_gpu, cand_tpu in candidates:
        argv = [colab_bin, "new", "-s", session]
        if cand_gpu:
            argv += ["--gpu", cand_gpu]
        elif cand_tpu:
            argv += ["--tpu", cand_tpu]
        if high_mem:
            argv.append("--high-mem")
        label = cand_gpu or cand_tpu or "CPU"
        deadline = time.monotonic() + timeout
        attempt = 0
        while True:
            attempt += 1
            remaining = deadline - time.monotonic()
            if attempt > 1 and remaining <= 0:
                break
            refuse_second_session(session, colab_bin)  # each try: a holder can come back
            say(
                f"provisioning Colab session {session} ({label}"
                + (f", attempt {attempt}" if attempt > 1 else "")
                + ")..."
            )
            try:
                out = processes.runner.run(
                    argv, capture_output=True, text=True, timeout=max(1.0, remaining)
                )
            except FileNotFoundError:
                die(
                    f"`{colab_bin}` is not on PATH; install with `uv tool install google-colab-cli`"
                )
            except subprocess.TimeoutExpired:
                last_err = f"timed out after {int(timeout)}s waiting for {label}"
                say(f"warning: {last_err}")
                break
            if out.returncode == 0:
                say(f"Colab session {session} ready ({label})")
                return session
            err = (out.stderr or out.stdout or "").strip()[-240:]
            last_err = f"{label} allocation failed ({out.returncode}): {err}"
            remaining = deadline - time.monotonic()
            if remaining <= 0 or retry_interval <= 0 or remaining <= retry_interval:
                say(f"warning: {last_err}")
                break
            say(f"warning: {last_err}; retrying in {int(retry_interval)}s ({int(remaining)}s left)")
            time.sleep(min(retry_interval, remaining))
    die(f"could not provision Colab session {session}: {last_err}")


def clear_ssh_slot(session: str, *, colab_bin: str = "colab") -> bool:
    """Take back the session's one ssh slot from a client that died holding it ("another `colab
    ssh` is connected", HTTP 429: every read fails on a live session; football-scans, 2026-12-18,
    6.5 hours idle). True when the forced connection got through."""
    close_control(session)
    try:
        out = processes.runner.run(
            [colab_bin, "ssh", "-s", session, "--force", "--", "true"],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False
    return out.returncode == 0


def stop_session(session: str, *, colab_bin: str = "colab") -> bool:
    """Terminate a Colab runtime so it stops consuming Compute Units."""
    close_control(session)
    try:
        out = processes.runner.run(
            [colab_bin, "stop", "-s", session],
            capture_output=True,
            text=True,
            timeout=30,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return False
    if out.returncode == 0:
        say(f"stopped Colab session {session}")
        return True
    return False


def usage_status(host_name: str, *, colab_bin: str = "colab") -> str:
    """Read-only status for a Colab host: account compute-unit balance and active sessions."""
    lines = [f"host {host_name} (colab)"]
    for sub in ("usage", "sessions"):
        try:
            out = processes.runner.run([colab_bin, sub], capture_output=True, text=True, timeout=30)
        except FileNotFoundError:
            return f"host {host_name}: `{colab_bin}` is not on PATH"
        except subprocess.TimeoutExpired:
            lines.append(f"-- {sub}: timed out")
            continue
        lines.append(f"-- {sub}")
        body = (out.stdout or out.stderr or "").strip()
        lines.append(body or "(empty)")
    return "\n".join(lines)
