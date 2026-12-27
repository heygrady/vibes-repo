---
name: test-doctor
description: Bring a test file or a package's tests on policy and keep them there - every test has a design goal written in the package's docs/, tests mirror src/ in tests/, nothing slow, flaky, redundant or asserting nothing - without chasing coverage; and the test tiers - the fast tier on every commit (the commit hooks) within seconds, no slow tier (infrastructure tests are deleted, not parked; legacy test:slow mechanics are being retired), evals, data validation and benchmarks as commands rather than tests, e2e as its own pathway (test:e2e, Playwright, its own server) for apps, and running the slow and e2e gates through a delegate. Also keeps the docs/ spec the tests check against. Use when asked to "use the test-doctor skill on <package or test file>", at the finish of the work loop for the tests you changed, when a test fails for a reason that is not a goof, when a test or suite is slow or the hooks report a gate over its time budget, when adding a test that needs a real model or big data or checks model accuracy, when adding UI tests to an app, or when the finish or a release calls for the slow or e2e gate. Usually handed to a mid-low agent.
---

# Test doctor

Tests are the executable half of a spec. The other half is the package's `docs/`: what the code
does and how it is supposed to work, in the domain's words. A good test checks one thing the doc
says. The goal is that every test has a reason to exist and every behavior that matters has a test.
Coverage numbers are not the goal; nobody edges toward 100%.

## The layout

```text
packages/foo/
  src/feature/index.ts      src/feature/bar.ts
  tests/feature/bar.test.ts                     (mirrors src/; toolchain skill, Tests)
  docs/feature.md           docs/feature/bar.md (mirrors src/ too, where there is something to say)
  README.md                                     (what the package owns; links docs/)
```

Python mirrors the same way under `src/<module>/`: `tests/feature/test_bar.py`,
`docs/feature/bar.md`. A flat `src/` with one test file per module already mirrors; nothing to
move. A doc covers a feature or module whose behavior needs words: rules,
formats, ids, edge cases, why it works this way. A thin module with an obvious job needs no doc of
its own; its feature's doc mentions it. An entry file that only re-exports (`index.ts`,
`__init__.py`) gets no doc; the README says what the package exports.

**How much:** length follows the number of rules, not modules. A module with a simple job gets
20 to 30 lines; one carrying many rules (ids, splitting, formats) gets what those rules need. Put
contracts first: an id formula, a file format, anything another package or repo depends on,
stated exactly. Then the rules, the why, and anything surprising (a slow drive, an unfiltered
read). Write what an agent new to the package would otherwise have to work out from the code.
While there, check the README against the code: its What's here (package-create skill) lists
what the entry file exports or the CLI routes, and a wrong signature is the usual find.

**Tools, apps, and packages with a CLI** (under `tools/`, `apps/`, or a package with
`[project.scripts]` or a `bin`) differ in three ways. Their public surface is the
command: tests drive `main(argv)` (or the CLI) and check exit codes and what it writes. They get a
run-level doc (`docs/run.md`: the steps of a run, what it writes, exit codes, the env roots) beside
the per-module docs. And their outside world never runs in a test: network, browser, downloads and
remote hosts are faked at the boundary (a tiny interface, a fake over a dict), and the doc says so. The `cli-feature` skill has the contract those tests check (help, version, streams,
exit codes) and how to drive a command in-process.

## The happy path

1. **Scope.** One test file, or one package (`tests/` and `docs/`). Note the test count before
   you start, and the time only if the suite takes more than a few seconds
   (`yarn vp test run <path>`, `uv run pytest <path> --durations=10`). A package too big for one
   pass: contracts first (ids, schemas, exports), then the rest, and list what is left in the ticket.
2. **Read the doc, then the tests.** For each test, name its design goal: the behavior it checks,
   in one line. Find where the doc says that behavior.
3. **Sort each test:**
   - **Keep:** a clear goal the doc states. Rename it so its name says the goal.
   - **Document:** a clear goal the doc does not state. Write the missing line or section in
     `docs/` (that is the spec catching up), then keep the test.
   - **Merge or drop:** asserts nothing new (a duplicate, a test of the language or a library),
     asserts nothing at all (runs without a meaningful `expect`/`assert`), or pins an internal
     detail no caller depends on. A test of configuration data (a constant, a dropped list) is
     kept only by turning it into a test of the behavior that data drives ("never lists a dropped
     source", not "the set contains X").
   - **Fix:** slow (over a second or two: make it fast, make it a command, or delete it; never
     slow-tier, [references/tiers.md](references/tiers.md), The slow tier is the skip tier), flaky
     (time, order, network, shared state), or in the wrong place (not mirroring `src/`). An
     existing slow-tier test gets the same sort: it is a test to delete or make fast, never to
     keep; one that scores a model or checks real data moves to an eval or a validation command.
4. **Gaps.** Read the doc the other way: a behavior that matters (a rule, an id formula, an edge
   case, a past bug) with no test gets one, through the public surface. First check the branch
   can be reached that way; a branch no input reaches is dead code to flag in your report (or
   remove with its owner's say), not a test to write. Leave the rest. A real model is stubbed at
   its boundary, and an app's pages are e2e's; model quality and real data
   are an eval or a validation command, not a test ([references/tiers.md](references/tiers.md),
   Not a test). Only when even that is impractical does the doc say it is untested, and why.
5. **Green, then report.** Run the tests from the repo root and from the package folder: a test
   that passes in only one has a working-directory dependency, and a cwd-relative default path
   in `src/` is a finding (resolve it from the repo or package root). pkg-doctor's `docs` warning
   going away for the package is the done signal for the docs half. Format, check, test. Report:
   same behavior asserted, test count and time before and after, docs written or changed, and
   anything left for a ticket.

## Tiers

Tests that run on every commit have to be fast, or people and agents start skipping them. So
nearly every test is in the fast tier. Two narrow pathways run outside it, each declared by the
package that needs it and run as a gate at set times:

| Tier | Runs                                                     | Who declares it                                  | Budget                       |
| ---- | -------------------------------------------------------- | ------------------------------------------------ | ---------------------------- |
| Fast | `yarn test`; the ceremony's gate; every commit runs the part it reaches (`test:changed`) | nobody: the root runs every package's `tests/`   | whole suite in seconds; each test well under a second |
| Slow | nothing, normally: in practice the skip tier             | legacy only: a `test:slow` script (TS), `@pytest.mark.slow` (Python) | being burned down to none |
| E2E  | `yarn test:e2e`; the e2e gate                            | the app: a `test:e2e` script and an `e2e/` folder | a minute or two per app     |

The root `test:slow` and `test:e2e` only fan out to the packages that declare them (toolchain
skill, `references/commands.md`, Root scripts). A package with no such script is not in that
tier, and nothing else is.

**The slow tier is the skip tier** (owner, 2026-12-10). Slow tests are never normally run, so
they check nothing and are highly suspect: most are not conforming. Write no new slow tests; for
each one that exists, make it fast (stub the model or process at its boundary, a fake of your own
interface, synthetic errors), turn a real-data check into a command, or delete it. "Keep it slow with
its need stated" is not a resolution. Virtually nothing qualifies for the live-data opt-out
(`slow` + `live_data`). Model quality, checking real data and speed are commands (an eval, a
validation command, a benchmark), not tests. The rules
and their reasons, CI fit, absent data, declaring slow tests, e2e (Playwright, its own port) and
what to do when the hooks say "over the time budget": [references/tiers.md](references/tiers.md).

**The gates.** The slow gate is not part of the finish or a release (there is nothing it should
hold). Run the e2e gate for the apps concerned:

- at the **finish of a ticket** that changed an app with e2e tests
  (work loop, finish);
- **before a release** of that app;
- during a **test-doctor** pass on an app that has them.

Not on every commit and not in the commit pass. Hand it to a delegate so the output stays out of
your context: "Use the test-doctor skill to run the slow gate (or the e2e gate) for `<package>`
and report a summary." Its commands and report: [references/tiers.md](references/tiers.md),
Running a gate.

## Policies

- **One test, one goal.** The test name says it (`"keeps ids stable when a block is split"`).
  Several asserts are fine when they check one goal.
- **Test through the surface.** Import what the package exports, or the module under test; avoid
  reaching into private helpers. A test that breaks on every refactor is pinning the wrong thing.
- **Fixture trees are data first:** build the rows, dicts or paths a test needs inline, so each
  test shows the shape it needs (Zero infrastructure in tests, below). A test makes no folder; a tool
  that does is the `test-temp-folders` skill's, not a test's.
- **Fixtures are small and named.** Shared ones in `tests/fixtures.ts` or `tests/conftest.py`
  (Python helpers there are fixtures, not functions to import: `from conftest import x` fails
  under pytest's importlib mode); a constant used by one test stays with it. When several files
  build the same input, a factory fixture (`make_source(...)` returning the plain data or a fake
  store) is the usual shape, never a folder. A test never needs big data: shrink it to a fixture, or make the check a
  validation command ([references/tiers.md](references/tiers.md), Not a test). The `vibes-test-live-data` pytest plugin
  enforces it: the repo lists its live roots (`live_data_roots`) and any test reading one fails; its
  Vitest twin, the `@heygrady/test-live-data-vitest/setup` setup file, reads the same
  `[tool.pytest.ini_options]` declaration, so the roots live in one place. Tests never load a Hugging Face model or tokenizer (owner, 2026-12-10): stub it at the
  boundary; the HF cache is a live root (`~/.cache/huggingface`, `$HF_HOME`).
- **Zero infrastructure in tests (owner, 2026-12-13).** "Do not write tests that touch a
  filesystem, a database, a network, or a subprocess. If you think your test needs real
  infrastructure (or even a simulated infrastructure engine like pyfakefs, memfs, or
  sqlite3(":memory:")), you are almost certainly wrong. Any test heavy enough to require real
  infrastructure is too slow to run continuously, which means nobody will run it, which means
  there is no point in writing it. Delete it instead." There is no exception list and no
  escape hatch: no `slow`, `disk_io` marker, `:memory:` database, `BytesIO` serialization engine,
  `pyfakefs`, `memfs`, `tmp_path`, RAM disk or real child process. The only approved patterns (nothing real ever runs):
  1. **Pass values, not addresses:** a decision core over plain data, tested thoroughly; a 1-3
     line unbranched I/O shell with no test.
  2. **Fake at your own boundary, never the driver's:** a tiny `Protocol` (TS interface) in
     domain terms and a test fake over a plain dict or `Map`. A code path that starts a process
     gets a port (inject it) and a fake. Never stand in an engine that completes the
     operation (`:memory:`, pyfakefs, memfs, a mocked `open` that returns data to read back).
  3. **Assert our contract with a resource, never the resource** (owner, 2026-12-13: "we would
     mock the FS because we _know_ what the standard library does. The test is that _we_ are
     using it according to our policy"). Refined the same day, London-school interaction testing
     with **only mock types you own** (Freeman and Pryce, _Growing Object-Oriented Software,
     Guided by Tests_, ch. 8; Fowler, "Mocks Aren't Stubs"): wrap the resource in a thin adapter
     of ours whose interface speaks the domain (`publish(name, payload)`, `archive(name)`,
     `run_git(args)`), never os flags. An orchestration test injects `Mock(spec=Port)` (TS: a
     typed spy implementing the interface) and asserts the call sequence, the arguments and how
     the result or error is handled. The real adapter is a few lines with no business logic and
     no unit test. **Never patch** `builtins.open`, `os`, `shutil`, `pathlib.Path`, `subprocess`
     or Node's `fs`/`child_process`, with or without a seam: (1) it tests implementation, not
     intent (`shutil.move` becoming `os.replace` breaks the test though the contract did not
     change); (2) stdlib contracts are wide and leaky (`open`'s flags, encoding, context
     manager); (3) patching `builtins.open` or `pathlib.Path` is globally brittle (it
     intercepts pytest and imports). Code with no seam gets one (extract the port) before it
     gets a test. Plain use (read a file, write a file) has no policy: no test.
  4. **Delete the test:** after extracting the logic, delete the remaining file, database,
     network and subprocess tests, any test that only asserts a file was written, copied, moved or
     deleted, duplicates (one parameterized in-memory test), and any test you are tempted to mark
     slow or skip. You have explicit permission to delete.

  Before and after, the delete list and sources: [references/infrastructure.md](references/infrastructure.md).
  The guards in `vibes-test-live-data` enforce it (live data, processes, disk) with burn-down
  baselines; the disk guard exempts only `pytester` runs. Retiring the slow tier's mechanics is the open
  ticket `.devnotes/tickets/open/261213-no-slow-escape-hatch.md`.
- **One seam convention.** A seam is an exported object (`export const search = { offsets: rg }`)
  or a context (a file system set for the test's async scope); a test replaces it in
  `beforeAll`/`beforeEach` and puts the real one back in `afterAll`/`afterEach` (pytest: a
  fixture with `monkeypatch`). Never at module load: fast-tier files share a worker
  (`isolate: false`), so an unrestored swap leaks into the next file. A test that needs a
  production constant smaller (a shard size, a batch) gets it from a seam too, not a scale fixture.
- **Test our side of the boundary; trust theirs.** Owner, 2026-11-13: "We don't need to test
  that externally tested things work unless those items have lost trust in some way ... keep our
  tests focused on the mocked contract." An external thing (a library, a tokenizer, a model, a
  service, real data, a real port or process) sits behind a thin adapter of ours; tests fake the
  adapter and check our logic, including its errors. A test that calls the real thing to see
  that it behaves as documented is not ours to write. The exceptions are narrow and written in
  the package's docs: the dependency has drifted or bitten us before, or its real behavior is
  undocumented. Even then it is one or two checks of the boundary only, run as a command when
  the dependency's version changes, never on a commit or in CI, and never pulling a model or a
  dataset into CI. A test that is not portable, or skips unless something real is present, is
  very likely off policy: find out what it touches before making it pass anywhere.
- **No silent skips.** A skip hides a test nobody sees fail. A declared dependency is imported
  plainly (no `importorskip`): missing, it fails. A blanket skip over files or folders with one
  generic reason is a switched-off suite; each skip that remains names the one thing it needs and
  the gate that runs it.
- **No behavior drift to go green.** Changing an expected value is a decision about the spec:
  update the doc in the same change, or it is a bug.
- **Docs describe, tests check.** The doc is prose a person or agent reads first; the tests
  prove it. When they disagree, find out which one is right and fix the other.
- **Not every line needs a test.** Glue, wiring and one-line wrappers are covered by the tests of
  what they wire.
- **Test the path the command takes.** When a command builds arguments for a function (a CLI
  `main` resolving a corpus, a resolver, defaults), the function's test passes what the command
  passes, or the test calls the command's builder. A test that calls the function bare, skipping
  an argument the command supplies, can pass on the exact bug the command ships (`example-legacy`,
  2026-12-10: the stage path backfill test ran without the product resolver, so a backfill that
  digested no named products passed). A required argument the command must supply is required in
  the signature, or the function refuses without it.

## Handing it off

The brief: "Use the test-doctor skill on `<package or test file>`." Add what changed and why if it
follows your own work. The delegate owns the test spec for that scope: tests and the matching
`docs/`, nothing in `src/` beyond what a fix needs (and it says so). Running a gate is its own
brief (Tiers, The gates).

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
