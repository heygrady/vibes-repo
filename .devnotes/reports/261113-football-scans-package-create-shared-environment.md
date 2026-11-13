---
repo: football-scans
skills: [package-create, toolchain]
agent: Codex, working agent
date: 2026-11-13
---

Creating scan-pages offline beside a live training driver on the shared hot branch.

## Friction

The package-create instruction “Install. `uv sync` (Python)” caused a delegate to run exact `uv sync --offline`, removing 16 existing distributions outside the workspace lock. The toolchain skill separately warns exact sync removes extras, but that warning was not in the package-create step. The user had explicitly said a driver was live. No process was stopped. All 16 were restored from the identical-version distributions in the owner's other local environment, with evidence in football-scans `.local/work/scan-pages/environment-restored.json`. Offline cache installation could not restore langcodes because its registry cache entry was absent.

## Suggested polish

Change package-create step 3 to `uv sync --inexact` for an existing shared environment, linking toolchain's exact-sync warning. Require agents not to reconcile away installed packages during another agent's live job. Preserve ordinary exact sync guidance for fresh environments.
