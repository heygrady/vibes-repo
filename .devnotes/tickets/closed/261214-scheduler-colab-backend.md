---
title: "vibes-scheduler: first-class Google Colab backend via colab-cli"
status: closed
track: standards
owner: main
from: owner
labels: [scheduler, colab, gpu]
created: 2026-12-14
updated: 2026-12-26
---

## Why

Owner (2026-12-14): "Do the quick proof and then integrate it as a first-class backend please."
Google AI subscriptions include Colab Compute Units and `google-colab-cli` (`colab`), which
provides `colab ssh --proxy-mode` (standard OpenSSH `ProxyCommand`, including `-A` agent
forwarding). Adding a `"kind": "colab"` host backend to `vibes-scheduler` lets repos run
existing job specs on Colab GPUs (T4, L4, A100, G4, H100) as overflow when the 5090 is busy
or when a job needs >32 GB VRAM, with the same upload, `private_git`, follow, verified pull,
and trust-ladder rules.

## Scope

- `colab.py` in `packages/scheduler`: `ColabRemote(Remote)` over `colab ssh --proxy-mode`,
  deterministic `session_name`, `ensure_session` (with optional `fallback_gpus`), `stop_session`,
  and `usage_summary`.
- `repo.py`: `"kind": "colab"` host entries in `hosts.json` (`gpu`, `tpu`, `high_mem`,
  `fallback_gpus`, `auto_stop`, optional `assets_home`), no `ssh` field required. `high_mem` stays
  `false`: never needed so far (owner, 2026-12-18); it needs a smoke test that hits a RAM limit first.
- `host.py` / `commands.py` / `environment.py`: detached `nohup` driver launch (`PID` file
  instead of `sbatch`/`SLURM_JOB`), `kill -0` state polling, direct `ssh -A` environment build
  for `private_git`, `colab usage` + `colab sessions` in `status`, and automatic `colab stop`
  after a completed pull (when `auto_stop` is true, the default) and on `stop`/`clean`.
- Unit tests (`tests/test_colab.py`, zero infrastructure via `FakeRemote`/`FakeRunner`) and
  docs (`docs/scheduler.md`).

## Done when

- [x] `colab.py` and Colab host support in `vibes-scheduler` implemented and documented.
- [x] Unit tests pass (`yarn fmt`, `yarn check`, `yarn test:py` green in `vibes-repo`: 230 passed, 61 shell selftests passed).
- [x] End-to-end smoke proof run on a real Colab GPU (`NVIDIA L4`, 24 GB VRAM, 52 GB RAM, 236 GB disk) via `vibes-scheduler` (`upload` -> detached `driver.sh` -> `torch 2.14.1+cu130` matmul -> sha256-verified pull -> auto `colab stop` in 1m23s).

## Log

- 2026-12-14 13:31: implemented `packages/scheduler/src/vibes_scheduler/colab.py`, wired `"kind": "colab"` into `repo.py`, `host.py`, `commands.py`, `environment.py`, `__init__.py`, and `docs/scheduler.md`. Added 8 unit tests in `tests/test_colab.py`. `yarn check` (including 61 shell selftests) and `yarn test:py` (230 passed) green. Real E2E proof on Colab L4 succeeded in 1m23s with sha256-verified pull and automatic `colab stop`.
- 2026-12-26: closed, completed. All three boxes ticked, the real L4 run among them; released in scheduler 0.12.0.
