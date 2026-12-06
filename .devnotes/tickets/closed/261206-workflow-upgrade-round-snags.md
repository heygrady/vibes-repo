---
title: "Rig snags from the upgrade round (six repos, test-impacted adoption)"
status: closed
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

Today's upgrade round (stock-vibes, vibes-model, vibes-package, vibes-repo-example, football-scans,
tecmo-super-bowl) moved every customer to the lean CI and `vibes-test-impacted` (PR #207,
[ADR 0004](../../../docs/decisions/0004-lean-ci-one-release-run.md)). Nine snags came back; each is
verified before it is fixed. Branch `fix/upgrade-round`.

## Findings

1. `repo-doctor pin <name>` refuses a Python package that is neither linked nor pinned: the first
   pin of a new cross-repo package should be one command.
2. `dependency-level` warns on a root dev-group tool's `[tool.uv.sources]` line (the shape
   test-impacted's README asks for); repos added exceptions.
3. `ci-workflow` `py-changed` fires in a repo with a uv workspace but no Python tests.
4. vibes-model's commit hook ran every Python test although the root has `test:changed`.
5. `vibes-test-impacted` requires Python 3.13; football-scans and tecmo are on 3.12.
6. `pin --latest` moves a Python pin to a tag whose `requires-python` excludes the repo's Python.
7. A stale install of a removed workspace with the same entry points broke test-impacted.
8. `hooks` rule flags an absolute `core.hooksPath` that names the right folder.
9. Adopting test-impacted needs `VIBES_REPO_GIT_TOKEN` and the `insteadOf` step; docs and a check.

## Outcome (2026-12-06, `fix/upgrade-round`)

1. Verified. `pin` finds a never-linked Python package by name (`findPyHost`: the standard's
   checkout, then `~/projects/<repo>`) and pins it in one step: the one declaring member's
   sources, else the root, added to the root's dev group when nothing declares it.
2. Verified. `dependency-level` accepts a root source for a package in the root's own
   `[dependency-groups]` (tooling). The README names that shape. Customers: vibes-model can drop
   its `vibes-test-impacted` exception; vibes-repo-example has it in `[project].dependencies`
   (still flagged): move it to the dev group and drop the exception.
3. Verified (vibes-package: `members = []`). `py-changed` fires only with Python tests in a uv
   member's `tests/`.
4. Not a rig bug. vibes-model's hook did run `yarn test:changed` (`.git/vibes-hooks/test.log`:
   "test-impacted: every test runs (pyproject.toml changed)"): the commit pinned
   `vibes-test-impacted` in `pyproject.toml`, and a manifest change runs every test by design.
5. Verified. `requires-python = ">=3.11"` (pytest-impacted's floor); its 19 tests pass on 3.11
   and 3.12 (`uv run --isolated --python 3.12 --with . --with pytest`); ruff targets py311 for it.
   Released at the ceremony as a patch.
6. Verified on tecmo (`links`: rig-core 0.20.0 and 0.19.1 need 3.13). `pin`, `pin --latest` and
   `links` take the newest tag whose `requires-python` admits the repo's floor (root
   `requires-python`, else `.python-version`) and print the newer tags skipped, with their range.
7. Partly. pytest-impacted 0.44 already skips an entry point that fails to load (logs it), so the
   likely break was the old distribution `uv sync --inexact` left behind (same `test-impacted`
   script and `package_init` entry point). Doc line in the README's Troubleshooting, no code.
8. Verified: an absolute path to the right folder was flagged. The rule compares folders
   (realpath), and the message says what to run.
9. Verified. README, toolchain `references/ci.md` (Shared tools and the reference workflow) and
   gh-repo (token table, the `insteadOf` line) name `VIBES_REPO_GIT_TOKEN` and the step;
   `repo-doctor check` warns `ci-workflow` `git-token` for a GitHub git source with `uv sync` and
   no `insteadOf` step.

## Log

- 2026-12-06: filed; work on `fix/upgrade-round`. All nine handled (one not a bug, one a doc line); closed.
