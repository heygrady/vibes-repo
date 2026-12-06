---
title: "Python tests by package: pick the uv workspace members a PR changed"
status: open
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

- [ ] A command (in the toolchain `yarn test:py` contract) runs the tests of changed members and
      their dependents; root `pyproject.toml`, `uv.lock` and `conftest.py` changes run all.
- [ ] `references/ci.md` teaches it beside `--changed`; the reference workflow uses it.
- [ ] Measured on stock-vibes: a docs-only or single-member change skips the backtest tests.

## Log

- 2026-12-06: filed from the lean CI work.
