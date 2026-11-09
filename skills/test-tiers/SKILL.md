---
name: test-tiers
description: The test tiers in vibes-style repos - the fast tier that runs on every commit (the commit hooks) and must stay within seconds, the slow tier as a narrow exception with a stated need that a package declares with its own test:slow script, and e2e as its own pathway (test:e2e, Playwright, its own server) for apps - what earns a slow test and what is a bug to fix, how a package declares slow or e2e tests, how the root fans out to them, how to run the slow and e2e gates quietly through a delegate, and what to do when a hook says a gate went over its time budget. Use when a test is slow, when the hooks report a timeout, when adding a test that needs a real model or a big dataset, when adding UI tests to an app, or when the finish or a release calls for the slow or e2e gate.
---

# Test tiers

Tests that run on every commit have to be fast, or people and agents start skipping them. So
nearly every test is in the fast tier. Two narrow pathways run outside it, each declared by the
package that needs it and run as a gate at set times:

| Tier | Runs                                                     | Who declares it                                  | Budget                       |
| ---- | -------------------------------------------------------- | ------------------------------------------------ | ---------------------------- |
| Fast | `yarn test`; every commit (pre-commit hook), every check | nobody: the root runs every package's `tests/`   | whole suite in seconds; each test well under a second |
| Slow | `yarn test:slow`; the slow gate                          | the package: a `test:slow` script (TS), `@pytest.mark.slow` (Python) | minutes; the test says its need |
| E2E  | `yarn test:e2e`; the e2e gate                            | the app: a `test:e2e` script and an `e2e/` folder | a minute or two per app     |

The root `test:slow` and `test:e2e` only fan out to the packages that declare them (toolchain
skill, `references/commands.md`, Root scripts). A package with no such script is not in that
tier, and nothing else is.

## Slow is a smell

**A test skipped by default is nearly worthless.** Nobody sees it fail until a gate runs it, so
it counts only where a gate does (The gates, below), and even then it fails far from the change
that broke it. The slow tier is not where a test goes because it is slow; a slow test is first a
test to fix:

1. **Make it fast.** A smaller fixture (ten rows, one page, one source, not the corpus); a stub at
   the boundary (the model, the server, the drive), with the real thing's contract checked once
   in a small test; one case instead of fifty; a temp dir instead of a real tree.
2. **Or delete it,** when it checks nothing the fast tier does not already check.
3. **Only then mark it slow,** when it has a **real need** that a fast test would lose:
   - a **real model** (the point is that the weights load and answer);
   - **big data that cannot be a fixture** (a real corpus, an archive drive, collected files);
   - a **full pipeline** whose point is the wiring end to end, and that loses it when stubbed.

"It takes 40 s" is not a need; it is a bug in the test. Neither is "it is flaky", "it touches
the network" (stub it) or "it was easier". Each slow test states its need in a comment or
docstring, one line naming the real thing (`# needs the 1.9 GB layout model`, `# reads the real
corpus on .archive`), and skips cleanly when that thing is absent (a model, data in
`.local/data/`, a mounted drive). A slow test whose comment names only a duration is the dumping
ground: fix it or delete it.

**CI fit is the filter.** A test that needs a heavy integration (an ML stack such as torch,
transformers or spacy, a model download, a GPU), an external service or anything else that would
be expensive or meaningless to run on a CI runner is not a fast test, and usually not a test at
all: stub the boundary and test the plumbing, or keep it slow-tier with its stated need. CI never
installs ML stacks or models; the type check lists such imports as allowed-unresolved, by module,
with the reason (owner, 2026-11-08: "a good filter for tests generally"; changeable for a
compelling reason).

**Absent data.** A test that reads data a clone may not have must not run in the fast tier, which
has to pass on any clone. Usually the fix is a small fixture; when the real data is the point, it
is slow-tier and says so.

## Declaring slow tests

- **TypeScript:** name the file `*.slow.test.ts` (the root `vite.config.ts` excludes those unless
  `SLOW_TESTS=1`), and give the package the script that runs them. It runs from the repo root so
  the root config applies; the path is the package's own folder, with a trailing `/` so
  `packages/foo-bar` is not caught:

  ```json
  "scripts": { "test:slow": "SLOW_TESTS=1 vp test run --root ../.. packages/foo/" }
  ```

  The package lists `vite-plus` in its devDependencies, like any package with its own scripts.
- **Python:** `@pytest.mark.slow`. A uv member has no scripts, so the marker is its declaration:
  the root `pyproject.toml` registers it and deselects it by default
  (`addopts = [..., "-m", "not slow"]`), and the root `test:slow:py` runs `pytest -m slow`, which
  collects only marked tests.
- pkg-doctor warns `slow-script` for a TS workspace with `*.slow.test.ts` and no `test:slow`:
  those tests never run.

## E2E, its own pathway

E2E tests are slow by nature and the only way to test a UI, so they are not slow-tier tests: they
have their own script, folder, gate and step in CI.

- **Where:** `e2e/` at the app's root, beside `tests/`, files named `<page or flow>.spec.ts`
  (Playwright's default match). Vitest never sees them (the root config reads `tests/`), and
  pkg-doctor's tests-layout leaves `e2e/` alone. Only apps have e2e; a library proves itself with
  fast tests.
- **How:** Playwright, for an Astro app. The app has `playwright.config.ts` beside its
  `package.json`, `@playwright/test` in its devDependencies, and `"test:e2e": "playwright test"`.
  The config's `webServer` builds and serves the app on its **own port**
  (`astro build && astro preview --port <n>`, `reuseExistingServer: false`), so a run starts and
  stops its own server and never touches the operator's dev server (toolchain skill,
  `references/commands.md`, Who owns the dev server). Chromium only, headless, the `list`
  reporter, output in the gitignored `test-results/`.
- **Agent harnesses:** Astro 7 backgrounds `astro preview` when it detects an agent, so
  Playwright sees the server exit and the orphan keeps the port. Set
  `env: { ASTRO_PREVIEW_BACKGROUND: "1" }` in the `webServer` to keep it in the foreground.
- **Shared data:** an e2e that needs shared data (a corpus on another drive) skips cleanly when it
  is absent: one `e2e/live-data.ts` helper that calls `test.skip` when the mount is missing. E2E
  never writes shared stores: skip a page whose GET writes, with the reason in a comment, or
  point the server at a temp root.
- **What:** a few smoke tests per app (each page renders its key content; each main flow
  completes), not a second unit suite. Logic belongs in fast tests under `tests/`.
- **Browsers:** `yarn workspace <app> exec playwright install chromium` once per machine and in
  CI. A run without them fails with Playwright's install hint: a setup step, not a red test.
- text-geometry's `apps/example-app` is the worked example. pkg-doctor warns `e2e-script` for a
  workspace with `e2e/` and no `test:e2e`.

## The gates

Run the slow gate and the e2e gate for the packages concerned:

- at the **finish of a ticket** that changed a package with slow tests, or an app with e2e tests
  (work loop, finish);
- **before a release** of that package or app;
- during a **test-doctor** pass on a package that has them.

Not on every commit and not in the commit pass. Hand it to a delegate so the output stays out of
your context: "Use the test-tiers skill to run the slow gate (or the e2e gate) for `<package>`
and report a summary." For one package the delegate runs:

| Gate | TypeScript                                | Python                               |
| ---- | ----------------------------------------- | ------------------------------------ |
| slow | `yarn workspace @scope/foo run test:slow` | `uv run pytest -m slow packages/foo` |
| e2e  | `yarn workspace @scope/site run test:e2e` | —                                    |

and `yarn test:slow` or `yarn test:e2e` for the whole repo. It reports one line per failure, the
totals and the time, and a test that skipped because its need was absent, with the need. The
result goes in the ticket's log: `slow gate: 12 passed in 3m40s`.

## When the hooks say "over the time budget"

The fast tier went past the hooks' budget (60 s by default), so the hook stopped it and the commit
went ahead. Find the slow tests (`uv run pytest --durations=10`,
`yarn vp test run --reporter=verbose`) and **speed each one up** (Slow is a smell, above); mark one
slow only for a real need. That is a quick fix: do it as part of the commit or the task you are
on. If the slowness is in another track's tests, ticket it on that track (work-loop triage).

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
