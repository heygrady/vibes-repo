# The command contract

This document owns the **repo command contract**: the standard root script names, what workspaces
provide to plug into them, and how to run focused package, file, and test commands from the root.
It exists so an agent that knows one vibes-style repo knows the commands of
all of them.

- **CI contract, caching, and GitHub Actions:** read [ci.md](ci.md) when wiring or debugging CI.
- **Formatter and linter scope:** read [formatter-scope.md](formatter-scope.md) when configuring
  `vite.config.ts` `ignorePatterns` or checking what `vp fmt` and `vp lint` skip.
- **Apps and dev server ownership:** read [apps.md](apps.md) when mapping app scripts (`build`,
  `dev`, `check`, `test`, `test:e2e`, `preview`) or working with a dev server.
- **Package dependencies and lockfiles:** read [dependencies.md](dependencies.md) when declaring
  workspace dependencies or translating between Yarn and uv.
- **Commit hooks and versions:** read [hooks-and-versions.md](hooks-and-versions.md) when
  configuring `vibes-hooks` or conventional commit versioning.
- **Lint baselines and whole-tree reformat:** read [lint-baseline.md](lint-baseline.md) when
  baselining lint findings, or [reformat.md](reformat.md) when running a repo-wide reformat.
- **Toolchain overview:** read [../SKILL.md](../SKILL.md) when you need the full monorepo setup.

Contents: [Root scripts](#root-scripts) · [One package, one file, one test](#one-package-one-file-one-test) ·
[Running a package's command](#running-a-packages-command) · [The package contract](#the-package-contract) ·
[Scripts and tasks: what earns a name](#scripts-and-tasks-what-earns-a-name) ·
[A legacy Deno-first repo](#a-legacy-deno-first-repo)

One set of names at the root of every repo, and the native tools for everything narrower. Below the
root there are no wrappers: Yarn, Vite+, uv, vitest, and pytest already have good patterns for one
package, one file, and one test, and those are what we teach.

**The goal: names follow the ecosystem.** When a word needs a meaning (`check`, `lint`, `fmt`,
`build`, `test`, `dev`), take it from the tools' conventions, in this order: **Vite+**, then
**Deno**, then **Cargo**, then **Yarn, uv, ty, ruff and tsc**. They already broadly agree; the
order settles the rest. These are naming conventions only: the stack is Vite+, then Yarn, then uv,
and Deno is a per-package exception (The package contract, below), not a root tool. So `fmt` (vp,
deno, cargo; uv says `format`), `--check` for a format check that fixes nothing (`vp fmt --check`,
`deno fmt --check`, `cargo fmt --check`), `check` as the gate (`vp check` runs format, lint and
types; `deno check` and `cargo check` and `ty check` and `tsc --noEmit` are the type half), `lint`
for the linter alone (`vp lint`, `deno lint`, clippy, `ruff check`), `test` run once (`vp test`),
`build` and `dev` as Vite+ means them.

## Root scripts

| Script           | Means, at repo scope                                                                 |
| ---------------- | ------------------------------------------------------------------------------------ |
| `yarn fmt`       | Fix everything auto-fixable: format and lint fixes, both languages. Always safe.     |
| `yarn fmt:check` | The format check: fails on unformatted files, fixes nothing.                         |
| `yarn lint`      | The linters alone, fixing nothing: `vp lint`, `ruff check`.                          |
| `yarn check`     | The gate: format check, lint, types, then the repo rules (code-rules, pkg-doctor).   |
| `yarn test`      | The fast tier, every workspace, both languages. What the ceremony's gate runs.       |
| `yarn test:changed` | The fast tier cut to the tests the uncommitted work reaches. What the commit hook runs. |
| `yarn test:slow` | The slow tier: fans out to the packages that declare it (test-doctor skill).         |
| `yarn test:e2e`  | The e2e tests: fans out to the apps that declare `test:e2e` (test-doctor skill).     |
| `yarn build`     | Build every workspace that has a `build` script, in dependency order.                |
| `yarn dev`       | Start the app stack, plus the watch build of any buildable package (`dev` scripts).  |

A repo with no apps has no `dev`; a repo with nothing to build has no `build`; a repo with no slow
tests has no `test:slow`, and one with no e2e tests no `test:e2e`. Nothing else is promised at the
root: a repo-specific script (`check:workspaces`, `ocr:batch`) is named `<standard name>:<part>`
when it is part of a standard one, and anything else by its domain.

**Language parts.** Each standard script is the sum of `:ts` and `:py` parts where the repo has
both languages, so you can choose: `yarn test:py`, `yarn check:ts`, `yarn build:ts`. Other parts
follow the same shape: `check:rules`, `check:packages`, `check:workspaces`, `test:workspaces`.
There is no `check:deno` or `lint:deno`: `vp check` type-checks and lints all the TS, and no root
`deno.json` exists.

```json
"fmt": "yarn fmt:ts && yarn fmt:py",
"fmt:ts": "vp check --fix",
"fmt:py": "uv run ruff check --fix && uv run ruff format",
"fmt:check": "vp fmt --check && uv run ruff format --check",
"lint": "yarn lint:ts && yarn lint:py",
"lint:ts": "vp lint",
"lint:py": "uv run ruff check",
"check": "yarn check:ts && yarn check:py && yarn check:rules && yarn check:packages",
"check:ts": "vp check",
"check:py": "uv run ruff check && uv run ruff format --check && uv run ty check",
"check:rules": "code-rules",
"check:packages": "pkg-doctor",
"test": "yarn test:ts && yarn test:py",
"test:ts": "vp test",
"test:py": "uv run pytest",
"test:changed": "yarn test:ts --changed && yarn test:py:changed",
"test:py:changed": "uv run test-impacted run",
"test:slow": "yarn test:slow:ts && yarn test:slow:py",
"test:slow:ts": "yarn workspaces foreach -A --exclude . run test:slow",
"test:slow:py": "uv run pytest -m slow || test $? -eq 5",
"test:e2e": "yarn workspaces foreach -A --exclude . run test:e2e",
"build": "yarn workspaces foreach -Apt --exclude . run build",
"dev": "yarn workspaces foreach -Api --exclude . run dev"
```

A one-language repo drops the parts (`"test": "vp test"`). `--exclude .` keeps the root's own
script out of the loop.

**Every tier: the root runner, then the packages' promises.** `test` runs the root runners over
every workspace's `tests/` (libraries need no script), plus `test:workspaces` where a package has
a runner the root cannot run (the Deno exception, below). The slow and e2e tiers have no root
runner: a package that has such tests declares the script itself (`test:slow`, `test:e2e`;
test-doctor skill), and the root fans out to exactly those with `yarn workspaces foreach -A
--exclude . run <script>`, which skips a workspace without the script. Python members have no
scripts, so their promise is `@pytest.mark.slow`, and `test:slow:py` runs only marked tests (`test
$? -eq 5` turns pytest's "no tests collected" into a pass). Each part exists only where something
declares it: a repo with slow tests only in Python has `"test:slow": "uv run pytest -m slow || test
$? -eq 5"` and no `:ts` part.

**The colon trap, and why a fan-out needs a declarer.** Yarn runs a script whose name has a colon
from whichever workspace declares it, when exactly one does (`yarn run`'s cross-workspace fallback),
and `foreach` then skips nobody. So a root `test:e2e` fan-out with no app declaring `test:e2e` has
the root as the one declarer: every workspace runs the root's fan-out again, and it never ends.
With one declaring package there are two declarers and the fallback is off. Drop the root part when
the last package that declares it goes; code-rules fails a root fan-out that no workspace declares
(`root-fanout`), and warns a root `test:slow` or `test:e2e` that runs a test runner itself instead
of fanning out. A Python app's server has no package script to call, so the root names it: `"dev":
"concurrently -n ts,py \"yarn dev:ts\" \"yarn dev:py\""`, with `dev:py` running `uv run uvicorn
<module>:app --reload`.

**`fmt:check`, `lint` and `check`.** `check` is the gate and contains the other two, as `vp check`
contains `vp fmt --check` and `vp lint`: the hooks and the finish run `check`, and `fmt:check` and
`lint` are two of its parts, for when you want just that answer (and for [ci.md](ci.md)). `lint` is
what Vite+ means by it, so with `typeCheck` on, `vp lint` also reports TypeScript type errors;
Python types stay in `check` (`ty check`). `fmt:check` is `fmt` plus the ecosystem's `--check`
flag, a script rather than `yarn fmt --check` because `fmt` chains two tools and also applies lint
fixes, so a flag cannot pass through; it is one line with no `:ts`/`:py` parts. Do not add aliases
(`format`, `format:check`, `typecheck`, `test:fast`) beside the standard names; one name per
meaning is what makes the promise worth having.

## One package, one file, one test

Run everything from the repo root (no `cd`), so every tool finds the root config.

| You want                    | TypeScript (vitest through Vite+)                   | Python (pytest through uv)                         |
| --------------------------- | --------------------------------------------------- | -------------------------------------------------- |
| one test                    | `yarn test:ts packages/x/tests/a.test.ts -t "name"` | `yarn test:py packages/x/tests/test_a.py::test_name` |
| tests matching a name       | `yarn test:ts -t "pattern"`                         | `yarn test:py -k "pattern"`                        |
| one file                    | `yarn test:ts packages/x/tests/a.test.ts`           | `yarn test:py packages/x/tests/test_a.py`          |
| one package                 | `yarn test:ts packages/x`                           | `yarn test:py packages/x`                          |
| what changed since a ref    | `yarn test:ts --changed` (or `--changed main`)      | `yarn test:py:changed` (or `--base main`)          |
| tests related to some files | `yarn vp test related src/a.ts`                     | (no equivalent; run the package)                   |
| the last failures           | (vitest reruns failures first by default)           | `yarn test:py --lf`; `--sw` steps through          |
| watch while editing         | `yarn vp test watch packages/x`                     | (none; rerun with `--lf`)                          |
| the whole repo              | `yarn test`                                         | `yarn test`                                        |

Arguments after `yarn test:ts` and `yarn test:py` go straight to `vp test` and `pytest`; after `yarn
test` they would reach only the last command, so pass them to a part. While editing, run the
focused form; `yarn test` is for the finish.

**`test:changed`: only what a change reaches.** No ref means the uncommitted work (staged,
unstaged and untracked against HEAD); a ref means the commits since its fork point with HEAD.
TypeScript: vitest's `--changed`, its module graph, with `forceRerunTriggers` for what a graph
cannot see ([ci.md](ci.md), Lean CI). Python: `test-impacted` (vibes-repo's
`packages/test-impacted`, a dev dependency pinned as a git source, cross-repo skill), which runs
pytest-impacted's import graph over the uv workspace; a manifest, the lockfile or the Python pin
changed beyond a version line runs every test, as does a change with no history to measure from,
and the root's `impacted_map` names files a test reads by path. The commit hooks run
`test:changed` (no ref), CI on a PR runs the parts with the base (`--changed HEAD^1`, `--base
HEAD^1`), and the ceremony's gate runs `yarn test`, the one full run. Owner (2026-12-06):
"Skipping stuff that hasn't changed is a huge savings most of the time." A one-language repo keeps
one part (`"test:changed": "vp test run --changed"`).

## Running a package's command

One recommended form per language, from the repo root:

| Language | Recommended                                                                      | For many packages                                     |
| -------- | -------------------------------------------------------------------------------- | ----------------------------------------------------- |
| TS       | `yarn workspace @scope/foo run <script>`                                         | `yarn workspaces foreach -A --exclude . run <script>` |
| Python   | `uv run pytest packages/foo` (tests), `uv run --package foo <cli>` (its command) | `uv run pytest` (every member)                        |

**Why these win.**

- `yarn workspace @scope/foo run <script>` runs the script the package itself declares, in its
  folder, with its bins on the `PATH`; it is what the root's own fan-outs call, so one package and
  every package are the same command. Keep the `run`: `yarn workspace x <name>` also works, but a
  Yarn command of the same name (`pack`, `version`, `info`) wins over the script. A missing script
  fails loudly ("Couldn't find a script").
- `yarn workspaces foreach -A --exclude . run <script>` runs it in each workspace that declares it,
  skipping the rest (mind the colon trap, Root scripts); add `-p` for parallel, `-t` for dependency
  order, `--since=main -R` for what changed.
- Python members have no scripts, and the uv workspace shares one `.venv` and the root's pytest,
  ruff and ty config, so the honest call is the tool with the package's path: `uv run pytest
  packages/foo` (the same as `yarn test:py packages/foo`). From the root, pytest finds the root
  `pyproject.toml` (a member's `pyproject.toml` with no `[tool.pytest]` table is passed over). `uv
  run --package foo` adds nothing for tests: it only makes sure foo and its dependencies are synced
  into the same `.venv` (inexact, so nothing is removed) before running the command in the current
  folder. Use it to run a member's own command (`[project.scripts]`) or a module (`uv run --package
  foo python -m foo.x`), where it says whose command it is.

**The alternatives, and when.** `yarn vp run @scope/foo#<script>` (Vite+'s task runner: caching,
`--filter "@scope/foo..."` to take its dependencies too) when you want those; it is not the fan-out
form, since `vp run` fails when no package has the task and `-r` includes the root. `cd` into the
package and `yarn <script>` is the same as the recommended form, but the rest of this contract runs
from the root. `uv run --directory packages/foo ...` changes the working folder, which is what a
test must not depend on (test-doctor skill).

| You want                         | Node workspace                                                   | uv member                                               |
| -------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| run one package's script         | `yarn workspace @scope/x run build`                              | `uv run --package x <cmd>`                              |
| its tests                        | `yarn test:ts packages/x`                                        | `uv run pytest packages/x`                              |
| its slow or e2e gate             | `yarn workspace @scope/x run test:slow` (or `test:e2e`)          | `uv run pytest -m slow packages/x`                      |
| a script across every package    | `yarn workspaces foreach -Apt --exclude . run build`             | `uv build --all-packages`                               |
| only packages changed since main | `yarn workspaces foreach --since=main -Rpt run build`            | —                                                       |
| a package and its dependencies   | `yarn vp run --filter "@scope/x..." build`                       | `uv sync --package x`                                   |
| build a wheel or tarball         | `yarn workspace @scope/x pack` (or `vp pack`)                    | `uv build --package x`                                  |
| run its CLI                      | `yarn <bin>` (a root devDependency)                              | `uv run <script>` (`[project.scripts]`)                 |
| lint or check one package        | `yarn lint:ts packages/x`, `yarn vp check packages/x`            | `yarn lint:py packages/x`, `uv run ty check packages/x` |
| a Deno-exception package's tests | `yarn workspace @scope/x run test` (its script runs `deno test`) | —                                                       |

`yarn vp ...` and a global `vp` both use the repo's pinned Vite+.

## The package contract

What a workspace provides to plug into the root commands:

- **Nothing, for a library used from source.** Its tests are under `tests/` and its code under
  `src/`; the root `vp check`, `vp test`, `ruff`, `ty` and `pytest` find them through the root
  config. No `test` or `check` script is needed, and none should restate the root's.
- **`build`**, when it has build output: an app, or a library published to a registry (`vp pack`).
  The root `build` finds it by name.
- **`dev`**, when it runs: an app's dev server (`astro dev`, `vite`), or a buildable library's watch
  build (`vp pack --watch`), so `yarn dev` keeps its dependents current.
- **`check`**, only for a checker the root cannot run (an app's `astro check`); the root runs every
  workspace `check` through `"check:workspaces": "yarn workspaces foreach -A --exclude . run check"`.
- **`test:slow`**, only when it has slow tests with a stated need (test-doctor skill): it runs them
  from the root, `SLOW_TESTS=1 vp test run --root ../.. <dir>/`. The root `test:slow:ts` fans out
  to it. A uv member marks them `@pytest.mark.slow` instead.
- **`test:e2e`**, for an app with e2e tests: `playwright test`, with `playwright.config.ts` and
  `e2e/` beside it (test-doctor skill). The root `test:e2e` fans out to it.
- **`test`**, only for a runner the root cannot run: the **Deno exception**. A package that needs
  WebGPU, or another web API Deno has and Node lacks, keeps its own `deno.json` beside its
  `package.json` and runs its tests with `"test": "deno test -A"`. The root adds
  `"test:workspaces": "yarn workspaces foreach -A --exclude . run test"` to `test`, and excludes
  that package from `vp test` in the root `vite.config.ts` (`test.exclude`). Its README says which
  API it needs. Nothing else in the repo uses Deno; a `deno.json` with no `package.json` is a legacy
  layout to migrate (pkg-doctor's `deno-only` warning).
- **A uv member** has no scripts: the root runs its checks and tests, `[project.scripts]` names its
  CLI, and a server it hosts is started by the root `dev:py`.

Which dependencies a package declares itself and which the root holds, and the Yarn-to-uv
translation: [dependencies.md](dependencies.md).

`pkg-doctor` checks the manifest side; `code-rules`' `agents-md` rule fails an `AGENTS.md` that
names a `yarn` script (or, in a legacy repo, a `deno task`) that does not exist.

## Scripts and tasks: what earns a name

A root script is a promise every agent can rely on, so the root holds the contract above and little
else. A list of root tasks is not documentation: a name with no doc says neither what a command does
nor why it exists, and it outlives the work it was made for. The policy is docs.

- **The root** holds the contract (and its `:part`s) plus a few repo commands that are cross-cutting
  and earn a name beyond convenience (installing the hooks, a machine-headroom check). Each is
  listed in AGENTS.md's scripts slot with one line; `code-rules`' `root-scripts` rule fails any
  other root script or task.
- **A tool's own commands are documented where its code lives**: its README, `docs/run.md`, or
  `docs/<feature>.md` (the repo's `docs/` for a cross-cutting one). The doc says what the command
  does, why it exists, and the exact call, written as the ecosystem's convention, not as a root
  alias: `yarn workspace <pkg> run <script>` or `vp run <pkg>#<script>`, `uv run --package <pkg>
  <cli>`, or the file itself (`node tools/x/src/cli.ts`, `uv run python -m x.y`). A workspace may
  keep its own scripts or tasks for the calls it runs often.
- **A one-off or an experiment** runs by direct call and gets no task. Its call goes in the ticket
  or report that ran it.
- **Retiring a task** means deleting it, once nothing current names it (other scripts, code,
  AGENTS.md, docs, skills, hooks, CI, open tickets and tracks, recent logs). Write the doc line
  first when the command is still wanted; git keeps the rest, so no "deprecated" alias stays.
- **When to review:** each agents-doctor and package-doctor pass, and adoption. A legacy repo
  inventories its tasks (what each runs, whether the target exists, last touch, who names it, who
  owns it), deletes the dead ones and duplicates, records the rest in the code-rules baseline, and
  burns them down by workspace, each owning track confirming what stays.

## A legacy Deno-first repo

There is no supported Yarn-less layout. A legacy Deno-first repo (a root `deno.json` with `deno
task`s) migrates: a root `package.json` with the contract above, Vite+ for format, lint, types and
tests, its members on `package.json`, and Deno kept only in the packages that need a web API Node
lacks. Until then loose mode (code-rules and pkg-doctor) reads its `deno.json` files, and
`vibes-hooks install --runner node` runs its hooks.

**When lint moves from `deno lint` to `vp lint`:** `deno lint` reaches only workspace members;
oxlint reaches every TS file, so expect findings deno never saw. Turn on deno's recommended rules
that oxlint's correctness category lacks (e.g. `example-legacy`'s `vite.config.ts` has the list:
`no-explicit-any`, `ban-ts-comment`, `no-var`, `prefer-const`, `require-await`...) so nothing
regresses, and baseline what `--fix` cannot fix ([lint-baseline.md](lint-baseline.md)). Do not take
`unicorn/no-useless-spread`'s fix on typed arrays: `[...u8.slice()]` to `u8.slice()` turns an array
into a `Uint8Array`. The reformat itself is a repo job: [reformat.md](reformat.md).
