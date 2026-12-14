# Test tiers

The detail behind the test-doctor skill's Tiers section: what earns a slow test, what is not a
test at all, how a package declares slow and e2e tests, how a gate runs, and the hooks' time
budget. The root scripts that fan out to them are the toolchain skill's
(`references/commands.md`, Root scripts).

## The slow tier is the skip tier

**Owner, 2026-12-10: slow tests are never normally run, and they are highly suspect.** A test
skipped by default checks nothing: nobody sees it fail, and a "slow with its need stated" test
becomes a parking lot (one wiring test here skipped silently for weeks on a stale Python pin).
There is no "only then mark it slow", and a test that needs real infrastructure (a file system,
a database, a network, a subprocess) is deleted, not parked here: owner, 2026-12-13, "Any test
heavy enough to require real infrastructure is too slow to run continuously, which means nobody
will run it, which means there is no point in writing it. Delete it instead"
([infrastructure.md](infrastructure.md)). For each slow test:

1. **Make it fast.** A smaller fixture (ten rows, one page, one source, not the corpus); the
   logic extracted to a function over plain data; a fake of your own interface over a dict
   (test-doctor skill, Zero infrastructure in tests), or `Mock(spec=Port)` of our own port asserting the calls we make (never a patched stdlib); one case instead of fifty. The real thing is
   trusted to do what its own tests say; disk guarantees are not tested.
2. **Or make it a command,** when what it checks is real data, a real model or a real artifact
   (below, Not a test).
3. **Or delete it,** when it checks nothing the fast tier does not already check.

"It takes 40 s", "it needs the real corpus", "it needs the real model", "it wires real
children" are not needs; each is one of the moves above. Virtually nothing qualifies for
the live-data opt-out (`slow` + `live_data`); a repo burns its slow tests down to none.

### Not a test

Three jobs look like slow tests and are not, because they do not pass or fail on a code change:

- **Model quality** (accuracy, a benchmark set, regressions between versions) is an **eval**: a
  command with its own report, run when the model or its data changes.
- **Checking real data** (the corpus is well formed, the archive matches its record) is a
  **validation command** run against the data, like a doctor. A bug it finds becomes a small
  fixture and a fast test.
- **Speed and load** is a **benchmark**, a command that reports numbers.

Each is a command (cli-feature skill), with a home in `docs/run.md`, not a test in any tier.

**CI fit is the filter.** A test that needs a heavy integration (an ML stack such as torch,
transformers or spacy, a model download, a GPU), an external service or anything else that would
be expensive or meaningless to run on a CI runner is not a fast test, and usually not a test at
all: stub the boundary and test the plumbing, or make the real check a command. CI never
installs ML stacks or models; the type check lists such imports as allowed-unresolved, by module,
with the reason (owner, 2026-11-08: "a good filter for tests generally"; changeable for a
compelling reason).

**Absent data.** A test that reads data a clone may not have must not run in the fast tier, which
has to pass on any clone. The fix is a small fixture; when the real data is the point, it is a
validation command (Not a test, above), not a slow test.

## Declaring slow tests (legacy, burning down)

Mechanics only, for tests that still exist; no new ones. Retiring them is the open ticket
`.devnotes/tickets/open/261213-no-slow-escape-hatch.md`.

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
  `references/apps.md`, Who owns the dev server). Chromium only, headless, the `list`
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
- vibes-repo-example's `apps/example-app` is the worked example. pkg-doctor warns `e2e-script` for a
  workspace with `e2e/` and no `test:e2e`.

## Running a gate

The delegate's commands, for one package:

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
`yarn vp test run --reporter=verbose`) and **speed each one up or delete it** (The slow tier is the skip tier,
above); never move one to the slow tier. That is a quick fix: do it as part of the commit or the task you are
on. If the slowness is in another track's tests, ticket it on that track (work-loop triage).

The commit pass catches one sooner: `vibes-flow commit --plan` names each test over a second in
its `slow` list (a warning, not red), so a slow test is fixed when it is written, not at a gate.
