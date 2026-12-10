---
title: "CI installs CPU torch and no agent CLIs: 2.4-3.5 GB of wheels a CPU runner never uses"
status: closed
track: workflow
created: 2026-12-10
updated: 2026-12-10
links:
  - .devnotes/tickets/open/261210-workflow-ci-cache-warm-on-main.md
---

## Why

tecmo-super-bowl's uv cache on CI was 3 GB: `uv sync --locked` installs the lock's CUDA build of
torch (torch 502 MB, plus `nvidia-*`, `triton` and `cuda-*`, about 2.4 GB) on a runner with no
GPU, where only a handful of tests import torch at all. Every cold CI run downloads it, every
cache save uploads it (97 s on a PR), and copies of it filled the repo's 10 GB Actions cache cap.
The lock is right to hold CUDA torch: the 5090 jobs sync from it. CI is the one place that should
not.

The same check (Linux cp313 wheel sizes from each `uv.lock`, 2026-12-10):

| Repo | Linux wheels | CUDA torch stack | Agent CLIs (via rig-core) |
| --- | --- | --- | --- |
| football-scans | 3.5 GB | yes | yes (335 MB) |
| tecmo-super-bowl | 3.4 GB | yes | yes (335 MB) |
| vibes-model | 3.3 GB | yes | yes (335 MB) |
| zelda-characters | 2.4 GB | yes | no |
| stock-vibes | 0.4 GB | no | yes (361 MB) |
| vibes-repo, vibes-repo-example | under 0.1 GB | no | no |

The Node side is clean: no package downloads a browser or Electron on install (`playwright-core`
does not; `sharp` is a small prebuilt).

## Plan

1. **CPU torch in CI.** CI syncs everything except the CUDA stack, then installs the CPU wheel of
   the lock's torch version (`uv sync --locked --no-install-package torch --no-install-package
   triton ...` for each `nvidia-*` and `cuda-*` package, then `uv pip install torch==<locked>
   --index-url https://download.pytorch.org/whl/cpu`). A repo-doctor helper or a small script
   computes the package list from `uv.lock`, so it never goes stale. Prove it in tecmo first (its
   `261210-ci-speed`): Install time and cache size before and after, and the torch tests pass.
2. **No agent CLIs in CI** once rig-core makes them an extra (vibes-model
   `261210-rig-core-agents-extra`): CI leaves the `agents` group out.
3. **The standard:** the toolchain skill's CI reference and the vibes-repo-example template's
   `ci.yml` carry both (the template gets the step even with no torch: it is a no-op there), and
   repo-doctor flags a CI that installs `nvidia-*` wheels.
4. **Roll out:** football-scans, vibes-model, zelda-characters (torch); stock-vibes (agent CLIs).

## Done when

- [x] tecmo proves it (PR #19): uv cache 2,992 -> 762 MB, cold Install 119 -> 59 s, the PR run 2m05s; the full Python run on Linux CPU torch passed in PR #20 (9,436 passed, 56 skipped; the run 4m24s).
- [x] Template and toolchain reference carry it (vibes-repo-example PR #12, toolchain references/ci.md); repo-doctor checks it (`uv-install`, 0.21.0).
- [x] Each repo rolled out: tecmo (PR #20), football-scans (PR #23), vibes-model (PR #101), stock-vibes (PR #207), zelda-characters (local main; no remote, so no CI). tecmo's uv cache is 762 MB with CPU torch and no agent CLIs.

## Log

- 2026-12-10: tecmo proved step 1 with `.github/scripts/uv-sync-cpu-torch.sh` (reads the CUDA stack from `uv.lock`, syncs without it, installs the CPU wheel of the locked torch; `UV_NO_SYNC=1` for later `uv run`). That script is the starting point for the template and the repo-doctor helper.
- 2026-12-10: closed. Step 2 landed as vibes-model `261210-rig-core-agents-extra` (rig-core 0.21.0); football-scans re-released block-store 0.7.2, documents-reader 0.5.1 and embeddings 0.3.4 so tecmo could pin them beside it.
