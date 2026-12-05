---
title: "scheduler: native `workspace` uploads (the uv workspace closure) in job specs"
status: closed
track: scheduler
labels: [scheduler, cross-repo, tecmo]
created: 2026-11-30
updated: 2026-12-04
---

Filed from tecmo-super-bowl (ticket `261130-rented-gpu-job-specs-package-lists`).

## Why

Job specs upload a repo entry as a hand-listed set of package folders; adding or renaming a workspace
package then breaks every spec (tecmo had 54 specs, 51 missing closure members). Tecmo now writes
`"workspace": ["<uv package>", ...]` plus only the extra `paths`, and a wrapper
(`tools/rented-gpu/job_uploads.py`, `run`) expands it to plain `paths` in a copy of the spec before
calling `vibes_scheduler.cli.main`. The scheduler is pinned and external, so tecmo carries the
expansion; it should live here.

## Do

- Accept `workspace` on an upload entry: expand to the root `pyproject.toml` and `uv.lock`, every
  member `pyproject.toml`, and `src`, `README.md`, `resources` of each member in the uv.lock
  dependency closure (dependencies, optional and dev, every extra); `paths` stays the extras.
- Optional per-repo data file for runtime folders that are not uv members yet (tecmo:
  `tools/rented-gpu/package-data.json`).
- Doctor: report hand lists that miss closure members; extras absent from the checkout are a warning
  (runtime inputs under `.local/`), `${TEMPLATE}` paths are skipped.
- Reference implementation and tests: tecmo `tools/rented-gpu/job_uploads.py`,
  `tools/rented-gpu/tests/test_job_uploads.py` (incl. a fake member added to a temp closure).

## Done when

- [x] A spec with `workspace` runs straight through the scheduler (2026-12-04, test_workspace.py); tecmo deletes its wrapper (tecmo's step, after it pins the release).

## Log

- 2026-12-04: built `vibes_scheduler.workspace` (members from `[tool.uv.workspace]` incl. globs and
  exclude, closure from uv.lock deps/optional/dev, `expand_upload`) and expanded in `Ctx` so run,
  preflight and localize all read plain `paths`. Data file is `workspaceData` in scheduler.json.
  Doctor is `vibes-scheduler doctor JOB.json...`. Docs in docs/spec.md. Tecmo-side cleanup (delete
  `job_uploads.py` wrapper, point `workspaceData` at `package-data.json`) waits on the release.
- 2026-12-04: closed as moved. Built and released here (PR #182). The one open step, tecmo deleting its `job_uploads.py` wrapper and pointing `workspaceData` at `package-data.json`, is a box on tecmo's `~/projects/_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md` (its scheduler pin step). Nothing is left to do in vibes-repo.
- 2026-12-04: Closed (completed; the consumer step moved to tecmo's ticket).
