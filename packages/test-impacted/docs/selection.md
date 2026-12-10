# Selecting the tests a change reaches

**Design goal.** Run the Python tests a change can reach and no others, and never miss one that
could fail: when unsure, run more. The Python twin of `vp test run --changed`: no ref for the
uncommitted work (the commit hooks), a ref for the commits since it (CI on a PR).

## How

1. The changed files: `git merge-base <base> HEAD` and `git diff` with `--base`; without it,
   `git diff HEAD` plus the untracked files (`changes.py`). No commit to measure from (an unknown
   ref, a shallow clone, a repo with no commit yet) runs every test.
2. A change to the root `pyproject.toml` (or one outside every member), `.python-version` or
   `pytest.ini` that is more than `version = "..."` lines runs every test, and so does a new one
   (untracked). A workspace member's own `pyproject.toml` does not: beyond a version line it
   reaches every test file in that member and in each member that depends on it, directly or
   through others (`[project]` dependencies, extras and dependency groups; `manifests.py`). A new
   member reaches its own tests. Nor does the workspace `uv.lock`: the packages whose version,
   source or dependencies moved reach every member that uses them, directly or through others,
   and those members' tests run; a member's own version bump moves nothing. A moved package only
   the root project uses (pytest, the linters, this tool) runs every test, and so does a change
   to the lock's settings (the Python range, resolution markers and options, the member list,
   overrides) or a lock that cannot be read (`lockfile.py`). The release ceremony bumps versions
   in manifests and the lockfile on every PR that versions; pytest-impacted's own rule (any
   change to those files) would make every such PR a full run, so it is switched off
   (`--no-dep-files`) and decided here. A `conftest.py` outside every workspace member also runs
   every test.
3. Otherwise, for each top-level module of each member with a changed file under `src/` or
   `tests/` (or a file the `impacted_map` points at), and for each tests tree (the top folders the
   members sit in, plus any plain `testpaths` folder outside them), pytest-impacted lists the test
   files that import the changed code, directly or through other modules. The runs go in
   parallel and their answers are joined (`select.py`).
4. `run` passes the list to pytest; no list is a pass.

The workspace is read from the root `pyproject.toml`: `[tool.uv.workspace]` `members` (globs, less
`exclude`) and the pytest settings (`testpaths`, `impacted_map`). Nothing is named for one repo.

## Why one run per module and tree

pytest-impacted takes one namespace module and one tests directory per run, and reads a `src/`
layout only from a path (`packages/x/src/vibes_x`; the bare `vibes_x` is "not found"). With every
member's `src/` given as an import root (a generated settings file with `pythonpath`), an import
by name resolves in every run, so a chain through three packages is followed; without them a
chain through two packages was lost (stock-vibes pilot, 2026-12-06: a vendor-alpaca change missed
market-data and backtest). Per run: about 0.3 s.

## What it adds to pytest-impacted

- **The package edge** (`package_init.py`). `from pkg.sub import x` runs `pkg/__init__.py`, which
  often re-exports the package. pytest-impacted links the import to `pkg.sub` only, so a change in
  one module missed the tests of code that imports another module of the same package (three
  misses against an independent import-closure oracle in the stock-vibes pilot). The extension
  adds an edge from each package to each module below it. The cost: a change anywhere in a
  package with an eager `__init__` reaches whatever imports anything from it.

**Decided: barrels stay, selection is about package-level.** An `__init__.py` that re-exports the
package (a barrel, as a TS `index.ts`) is the standard shape and stays: it is better for
maintenance, and selection is then roughly package-level, the same as vitest's `--changed` through
a TS barrel. We do not restructure exports (thin `__init__`, PEP 562 lazy `__getattr__`) to make
tests easier to filter. Owner (2026-12-06): "I would not want to implement a code change to how we
export or manage code just to make tests easier to filter. We don't need to chase this to bizarre
extremes." Evidence (stock-vibes pilot): a change to a base package (market-store, instruments,
replay) ran 40-80% of the test files; docs, version-only, leaf and test-only changes ran few or
none, which is where the savings are.
- **`--conftest-imports`**: a conftest that imports changed code selects every test below it.
- **`impacted_map`** (root pytest settings, `"glob=path"` lines): files read by path, named as the
  code or test that reads them.

## Cannot see

- Strings that name a module (`import_module("x")`), and files read by path that are not in
  `impacted_map`: add a line.
- A deleted module: pytest-impacted drops deletions, so a test still importing it is not picked.
  `ty check` (in `yarn check`) reports the broken import.
- Tests outside the trees above.

## Where the whole suite runs

Nowhere on its own in CI on a PR, and not in the commit hooks: the release ceremony's gate
(`yarn test` in `vibes-flow ceremony`) runs every test on every landing, and a CI run by hand
(`workflow_dispatch`) runs them all.

## Tests (`tests/`)

They build a three-member workspace in a temp git repo (`conftest.py`) and check each rule:

- a change reaches the tests importing it, through another package and through a package
  `__init__`; an unrelated package reaches only its own tests; a docs change reaches none;
- the package edge: importing `pkg.other` reaches a change in `pkg.core` that `pkg/__init__`
  loads (fails with the extension disabled);
- a file in `impacted_map` counts as the code that reads it;
- version-only manifest and lockfile changes select nothing, committed or not; a member's
  manifest reaches its tests and its dependents' (declared or through a dependency group), one
  with no dependents only its own, a new member its own; a lock bump reaches the members that
  use what moved, nothing when nothing uses it, everything when only the root uses it (with a
  root package entry or only the manifest's groups); a lock setting change, an unreadable lock,
  the root manifest, a conftest outside the members, an unknown base or a repo with no commit
  runs everything;
- the uncommitted mode: an edit and an untracked test file are reached, a clean tree reaches none;
- the command line: help, version, usage errors, the list and its JSON, and `run`'s exit codes
  (nothing reached is a pass, a failing reached test fails).
