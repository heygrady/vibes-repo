---
name: test-doctor
description: Bring a test file or a package's tests on policy and keep them there - every test has a design goal written in the package's docs/, tests mirror src/ in tests/, nothing slow, flaky, redundant or asserting nothing - without chasing coverage; and the test tiers - the fast tier on every commit (the commit hooks) within seconds, the slow tier as a narrow exception (a contract test against a real model or dependency, a few wiring tests) declared by the package's own test:slow, evals, data validation and benchmarks as commands rather than tests, e2e as its own pathway (test:e2e, Playwright, its own server) for apps, and running the slow and e2e gates through a delegate. Also keeps the docs/ spec the tests check against. Use when asked to "use the test-doctor skill on <package or test file>", at the finish of the work loop for the tests you changed, when a test fails for a reason that is not a goof, when a test or suite is slow or the hooks report a gate over its time budget, when adding a test that needs a real model or big data or checks model accuracy, when adding UI tests to an app, or when the finish or a release calls for the slow or e2e gate. Usually handed to a mid-low agent.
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
remote hosts are stubbed at the boundary or pointed at a temp dir through env-var roots, and the
doc says so. The `cli-feature` skill has the contract those tests check (help, version, streams,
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
   - **Fix:** slow (over a second or two: make it fast, make it a command, or drop it; never
     slow-tier, [references/tiers.md](references/tiers.md), The slow tier is the skip tier), flaky
     (time, order, network, shared state), or in the wrong place (not mirroring `src/`). An
     existing slow-tier test gets the same sort: it is a test to make fast or delete, never to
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
each one that exists, make it fast (stub the model or process at its boundary, an in-memory fake
port, synthetic errors), turn a real-data check into a command, or delete it. "Keep it slow with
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
  test shows the shape it needs (No file system in tests, below). A real folder (a git repo for a
  child process) is the exception; it comes from the package's one cleaning helper (`tmp_path`
  in pytest), never a bare `mkdtemp`: see the `test-temp-folders` skill.
- **Fixtures are small and named.** Shared ones in `tests/fixtures.ts` or `tests/conftest.py`
  (Python helpers there are fixtures, not functions to import: `from conftest import x` fails
  under pytest's importlib mode); a constant used by one test stays with it. When several files
  build the same input on disk, a factory fixture (`make_source(...)` returning a folder) is the
  usual shape. A test never needs big data: shrink it to a fixture, or make the check a
  validation command ([references/tiers.md](references/tiers.md), Not a test). The `vibes-test-live-data` pytest plugin
  enforces it: the repo lists its live roots (`live_data_roots`) and any test reading one fails; its
  Vitest twin, the `@heygrady/test-live-data-vitest/setup` setup file, reads the same
  `[tool.pytest.ini_options]` declaration, so the roots live in one place. Tests never load a Hugging Face model or tokenizer (owner, 2026-12-10): stub it at the
  boundary; the HF cache is a live root (`~/.cache/huggingface`, `$HF_HOME`).
- **No real processes (owner, 2026-12-11).** A fast test starts no child process (`subprocess`,
  `os.system`, `posix_spawn`, `fork`/`exec`, asyncio, multiprocessing; Node's `child_process`): a
  test that needs one is a smell. Give the code a seam (inject the runner or spawner) and pass a
  fake, or make the check a command; never move it to the slow tier to dodge the guard. The same
  two packages enforce it, on once installed: `process_baseline` lists offenders burning down (a
  stale entry is reported), `slow` tests and `pytester` runs are exempt, and `process_guard =
  false` or `VIBES_TEST_PROCESS_GUARD=0` turns just this part off.
- **No file system in tests (owner, 2026-12-13).** "Tests that write real files to a disk are
  silly tests that likely should not exist at all." Make the file system disappear from the
  test; never fake it by habit, and never mount a RAM disk (`hdiutil`, `diskutil`, `/Volumes`,
  `/dev/shm`: the 2026-12-10 RAM-disk answer is retired). Climb this ladder only when blocked:
  1. **Pure logic** (most tests): business rules take domain objects, typed dicts or lists,
     never connections, cursors, ORMs, DataFrames from disk or buffers, or file streams; the
     reading or writing shell is 1-3 unbranched lines with no test of its own (functional core,
     imperative shell).
  2. **A port:** state the workflow reads or writes sits behind a small `Protocol` (TS
     interface); tests inject an in-memory fake backed by a plain dict or list (a fake
     repository, a dict of path to bytes, the repo's file-system seam), not an engine.
  3. **One adapter contract test per adapter class:** the only place for SQLite or DuckDB on
     `":memory:"` or `io.BytesIO` Parquet/Arrow serialization, verifying SQL, ORM mapping or
     schema translation (schema from the production DDL). Never in business-logic tests.
  4. **A fake file system** (`pyfakefs` scoped to the test, `memfs` in TS): quarantine for legacy
     code whose I/O is tangled with its logic, with a `TODO(test-burndown)`; not a destination.
  5. **`tmp_path`, last:** only where the code crosses into the kernel or C and cannot be given a
     seam: a child process's files, a library that opens a path itself, locks, links,
     permissions, atomic rename. One or two per boundary, marked `@pytest.mark.disk_io` (capped
     by `disk_io_max`); never `slow` to dodge the disk guard.
  - **Stub at the domain boundary, never the driver boundary** (owner, 2026-12-13: "Mock/stub at
    the domain boundary, not the driver boundary"): fake your own repository or storage interface
    returning domain types; never mock `cursor.execute`, `builtins.open` or `fs.readFileSync`.
  - **Ports, not engines** (owner, 2026-12-13): "Recommending :memory: SQLite or BytesIO Parquet
    still encourages agents to wire an infrastructure engine into unit tests, which is just a
    faster version of the same coupling problem." An in-memory database run just to `SELECT` rows
    for a function to process pays schema, migration and SQL setup for a list of records. Sources:
    Clean Architecture, Hexagonal Architecture, Cosmic Python (Repository).
  - **Off policy:** testing the standard library (that `write_text` writes, `json.dump` makes
    JSON); a function taking a `Path` only to read it ("path-obsessed": take the data); a temp
    file written to compare two strings; a config file written per flag (build the config
    object); a folder tree built to test a filter (pass the paths).
  - Disk guarantees (atomic rename, fsync, links) are not tested; error paths raise synthetic
    errors through the seam (ENOSPC, EACCES, a failed rename). Tiny fixtures always.
  - A disk guard with a burndown baseline, like the process guard's, is the ratchet
    (vibes-repo `261213-tests-rarely-write-files`).
  - How to burn one down, pattern by pattern, with examples:
    [references/file-system.md](references/file-system.md).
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
  an argument the command supplies, can pass on the exact bug the command ships (tecmo,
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
