---
name: test-tiers
description: The two test tiers in vibes-style repos - a fast tier that runs on every commit (the commit hooks) and must stay within seconds, and a slow tier that runs as a gate at set points (finishing a ticket that touched it, before a release, a test-doctor pass) - how to mark a slow test, how to run the slow gate quietly through a delegate, and what to do when a hook says a gate went over its time budget. Use when a test is slow, when the hooks report a timeout, when adding a test that needs a real model or a big fixture, or when the finish or a release calls for the slow gate.
---

# Test tiers

Tests that run on every commit have to be fast, or people and agents start skipping them. Tests
that are slow for a good reason (a real model, a big fixture, a full pipeline) still need to run,
just not on every commit. So there are two tiers, and the slow one is a gate with set times.

| Tier | Runs                                                                  | Budget                                  |
| ---- | --------------------------------------------------------------------- | --------------------------------------- |
| Fast | `yarn test`; every commit (pre-commit hook), every check step         | whole suite in seconds; each test well under a second |
| Slow | `yarn test:slow`; the slow gate (below)                               | minutes are fine; say how long in the test |

## Marking a slow test

- **Python:** `@pytest.mark.slow`. The root `pyproject.toml` registers the marker and deselects it
  by default (`addopts = [..., "-m", "not slow"]`); `yarn test:slow` runs `pytest -m slow`.
- **TypeScript:** name the file `*.slow.test.ts`. The root `vite.config.ts` excludes those unless
  `SLOW_TESTS=1`, which `yarn test:slow` sets.
- A slow test says why in its docstring or a comment (`# loads the 1.9 GB model`), and skips
  cleanly when what it needs is absent (data in `.local/data/`, a model, a server). A test that
  reads data that may be absent (an archive drive, collected files) is slow-tier even when it is
  fast with the data warm: the fast tier must pass on any clone.
- First try to make it fast: a smaller fixture, a stub at the boundary, one case instead of fifty.
  Slow is for tests that would lose their point if made fast.

## The slow gate

Run the slow tier, for the packages concerned:

- at the **finish of a ticket** that changed a package with slow tests (work loop, finish);
- **before a release** of a package;
- during a **test-doctor** pass on a package that has them.

Not on every commit and not in the commit pass. Hand it to a delegate so the output stays out of
your context: "Use the test-tiers skill to run the slow gate for `<package>` and report a summary."
The delegate runs `yarn test:slow` for the whole repo; it takes no path, so for one package it runs `uv run pytest -m slow <package>/tests`,
`SLOW_TESTS=1 yarn vp test run <package>` (or both, in a mixed package), and reports one line per failure plus the totals and
the time. Put the result in the ticket's log: `slow gate: 12 passed in 3m40s`.

## When the hooks say "over the time budget"

The fast tier went past the hooks' budget (60 s by default), so the hook stopped it and the commit
went ahead. Find the slow tests (`uv run pytest --durations=10`, `yarn vp test run --reporter=verbose`)
and speed each one up or mark it slow. That is a quick fix: do it as part of the commit or the
task you are on. If the slowness is in another track's tests, ticket it on that track
(work-loop triage).

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
