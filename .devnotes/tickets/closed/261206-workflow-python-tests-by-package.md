---
title: "Python tests by package: pick the uv workspace members a PR changed"
status: closed
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

Follow-up to [the lean CI ticket](261206-workflow-lean-ci-one-release.md). Light CI on PRs runs
only the TypeScript tests the change reaches (`yarn test:ts --changed HEAD^1`, vitest's module
graph). Python has no counterpart: `yarn test:py` runs everything.

Build the counterpart. On PRs, pick Python tests by uv workspace member: the changed members plus
their dependents. A change to the root `pyproject.toml`, `uv.lock` or a `conftest.py` runs all.

The case for it: stock-vibes' backtest tests are about 100 of ~140 s of test CPU. Coordinate with
stock-vibes' `261206-tooling-fast-test-tier` (its fast-tier ticket) so the two do not pick
different cuts.

## Done when

- [x] A command in the contract: `yarn test:py:changed` (`uv run test-impacted run`,
      `packages/test-impacted`, `vibes-test-impacted`), finer than members: pytest-impacted's import
      graph over the workspace. A manifest, `uv.lock` or `.python-version` change beyond version
      lines, a conftest outside the members, or no history runs all.
- [x] `references/ci.md` teaches it beside `--changed`; the reference workflow and vibes-repo's CI
      use it; repo-doctor `ci-workflow` warns `py-changed`. The hooks run `test:changed`.
- [x] Measured on stock-vibes (its pilot, `261206-repo-impacted-python-tests` there): docs-only and
      version-only changes select none, leaf changes a few files; a base-package change 40-80%.

## Log

- 2026-12-06: filed from the lean CI work.
- 2026-12-06: owner, on pytest-impacted: "This should probably become part of our rig." Built as
  `packages/test-impacted` from stock-vibes' pilot (tools/test-impacted), generalized to any uv
  workspace, plus the uncommitted mode for the hooks (`test:changed`); ADR 0004 amended. Barrel
  `__init__` files stay (owner: "We don't need to chase this to bizarre extremes"), recorded in
  the package's docs/selection.md. PR feat/impacted-tests.
