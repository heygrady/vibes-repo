---
title: "test-impacted: a member's pyproject.toml change runs every test; scope it to the member and its dependents"
status: open
track: workflow
created: 2026-12-10
updated: 2026-12-10
---

## Problem

`packages/test-impacted/src/vibes_test_impacted/changes.py` lists `pyproject.toml` in
`FULL_RUN_FILES` (any path), so a dependency change in one workspace member's `pyproject.toml`
runs the whole suite (version-only lines are already exempt). In tecmo-super-bowl, PR #12 ran
all 9,483 Python tests (2m42s on the runner) because `packages/tsb-ratings-model/pyproject.toml`
changed.

## Plan

Only the root `pyproject.toml` (pytest config, workspace list, dev deps), `uv.lock`,
`.python-version` and `pytest.ini` force a full run. A member's `pyproject.toml` selects that
member's tests and the tests of members that depend on it (the workspace dependency graph the
tool already reads). A `uv.lock` change could later narrow the same way (packages whose locked
versions moved), but that is a second step.

## Done when

- [x] A member `pyproject.toml` change runs that member's and its dependents' tests; root files
      still force a full run; tests and `docs/selection.md` say so (`manifests.py`: the graph from
      `[project]` dependencies, extras and dependency groups).
- [ ] Released (0.3.0 with the lock step); every repo pins it.

## Log

- 2026-12-10: filed from tecmo's CI speed work (Deno exit session).
- 2026-12-10: built (`manifests.py`, 4 new or changed tests, 22 green). A new member now reaches its own tests instead of everything. A `uv.lock` change still runs everything (the ticket's second step).
- 2026-12-10: second step built (`lockfile.py`): a lock change reaches the members using what moved; root-only tooling, lock settings or an unreadable lock run everything. Checked on tecmo's history: rig-core 0.21.0 bump -> 14 of 19 members; stage-receipts -> 3; test-impacted bump and member-list changes -> everything.
