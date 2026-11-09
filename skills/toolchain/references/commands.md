# The command contract

One set of names at the root of every repo, and the native tools for everything narrower. The
root scripts are a promise: an agent that knows one vibes-style repo knows the commands of all
of them. Below the root there are no wrappers: Yarn, Vite+, uv, vitest and pytest already have
good patterns for one package, one file and one test, and those are what we teach.

**The goal: names follow the ecosystem.** When a word needs a meaning (`check`, `lint`, `fmt`,
`build`, `test`, `dev`), take it from the tools' conventions, in this order: **Vite+**, then
**Deno**, then **Cargo**, then **Yarn, uv, ty, ruff and tsc**. They already broadly agree; the
order settles the rest. These are naming conventions only: the stack is Vite+, then Yarn, then uv,
and Deno is a per-package exception (The package contract, below), not a root tool.
So `fmt` (vp, deno, cargo; uv says `format`), `--check` for a format check that fixes nothing
(`vp fmt --check`, `deno fmt --check`, `cargo fmt --check`), `check` as the gate
(`vp check` runs format, lint and types; `deno check` and `cargo check` and `ty check` and
`tsc --noEmit` are the type half), `lint` for the linter alone (`vp lint`, `deno lint`, clippy,
`ruff check`), `test` run once (`vp test`), `build` and `dev` as Vite+ means them.

## Root scripts

| Script       | Means, at repo scope                                                                 |
| ------------ | ------------------------------------------------------------------------------------ |
| `yarn fmt`   | Fix everything auto-fixable: format and lint fixes, both languages. Always safe.      |
| `yarn fmt:check` | The format check: fails on unformatted files, fixes nothing.                     |
| `yarn lint`  | The linters alone, fixing nothing: `vp lint`, `ruff check`.                          |
| `yarn check` | The gate: format check, lint, types, then the repo rules (code-rules, pkg-doctor).   |
| `yarn test`  | The fast tier, every workspace, both languages. What the commit hook runs.           |
| `yarn test:slow` | The slow tier: fans out to the packages that declare it (test-doctor skill).     |
| `yarn test:e2e` | The e2e tests: fans out to the apps that declare `test:e2e` (test-doctor skill).    |
| `yarn build` | Build every workspace that has a `build` script, in dependency order.                |
| `yarn dev`   | Start the app stack, plus the watch build of any buildable package (`dev` scripts).  |

A repo with no apps has no `dev`; a repo with nothing to build has no `build`; a repo with no
slow tests has no `test:slow`, and one with no e2e tests no `test:e2e`. Nothing else is
promised at the root: a repo-specific script (`check:workspaces`, `ocr:batch`) is named
`<standard name>:<part>` when it is part of a standard one, and anything else by its domain.

**Language parts.** Each standard script is the sum of `:ts` and `:py` parts where the repo has
both languages, so you can choose: `yarn test:py`, `yarn check:ts`, `yarn build:ts`. Other parts
follow the same shape: `check:rules`, `check:packages`, `check:workspaces`,
`test:workspaces`. There is no `check:deno` or `lint:deno`: `vp check` type-checks and lints all
the TS, and no root `deno.json` exists.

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
scripts, so their promise is `@pytest.mark.slow`, and `test:slow:py` runs only marked tests
(`test $? -eq 5` turns pytest's "no tests collected" into a pass). Each part exists only where
something declares it: a repo with slow tests only in Python has
`"test:slow": "uv run pytest -m slow || test $? -eq 5"` and no `:ts` part.

**The colon trap, and why a fan-out needs a declarer.** Yarn runs a script whose name has a colon
from whichever workspace declares it, when exactly one does (`yarn run`'s cross-workspace
fallback), and `foreach` then skips nobody. So a root `test:e2e` fan-out with no app declaring
`test:e2e` has the root as the one declarer: every workspace runs the root's fan-out again, and
it never ends. With one declaring package there are two declarers and the fallback is off. Drop
the root part when the last package that declares it goes; code-rules fails a root fan-out that
no workspace declares (`root-fanout`), and warns a root `test:slow` or `test:e2e` that runs a test
runner itself instead of fanning out. A Python app's server has no package script to call, so the root names
it: `"dev": "concurrently -n ts,py \"yarn dev:ts\" \"yarn dev:py\""`, with `dev:py` running
`uv run uvicorn <module>:app --reload`.

**`fmt:check`, `lint` and `check`.** `check` is the gate and contains the other two, as
`vp check` contains `vp fmt --check` and `vp lint`: the hooks and the finish run `check`, and
`fmt:check` and `lint` are two of its parts, for when you want just that answer (and for CI,
below). `lint` is what Vite+ means by it, so with `typeCheck` on, `vp lint` also reports
TypeScript type errors; Python types stay in `check` (`ty check`). `fmt:check` is `fmt` plus the ecosystem's `--check` flag, a script
rather than `yarn fmt --check` because `fmt` chains two tools and also applies lint fixes, so a
flag cannot pass through; it is one line with no `:ts`/`:py` parts. Do not add aliases
(`format`, `format:check`, `typecheck`, `test:fast`) beside the standard names; one name per
meaning is what makes the promise worth having.

## What vp fmt and vp lint reach

Unscoped, `vp fmt` and `vp lint` walk the whole repo minus `.gitignore`, and a path or glob
named on the command line (an agent's `vp fmt '**/*.md'`, a hook's staged list) reaches through
symlinks. So the root `vite.config.ts` says what they never touch, rather than every script
naming its folders:

```ts
const ignored = [
  "**/node_modules/**",
  "**/.yarn/**",
  "**/.venv/**",
  "**/dist/**",
  "**/.astro/**",
  ".local/**",
  ".archive/**",
  // Skill links into vibes-repo (repo-create `references/adopting.md`): another repo's
  // files, never formatted from here.
  ".agents/**",
  ".claude/**",
];

export default defineConfig({
  fmt: {
    // Devnotes prose is written by hand. Data JSON is written by code (JSON.stringify,
    // json.dump, the baselines), so formatting it would churn every regeneration: only the
    // manifests are formatted.
    ignorePatterns: [
      ...ignored,
      ".devnotes/**",
      "**/*.json",
      "!**/package.json",
      "!**/tsconfig*.json",
      "!**/deno.json",
    ],
    // printWidth, semi, singleQuote, sortPackageJson...
  },
  lint: { ignorePatterns: ignored /* plugins, rules, options, overrides... */ },
});
```

- **`.agents/**` and `.claude/**`** are always in: they hold the skill links, and a format
  through them rewrites vibes-repo's files from a customer repo. Repo-only skills there are
  prose, formatted by hand like the linked ones.
- **Data JSON** is anything a program writes (`JSON.stringify(x, null, 2)`, `json.dump(indent=2)`,
  `code-rules.baseline.json`): oxfmt collapses short arrays, so each regeneration would churn
  (e.g. +17k/-56k lines in tecmo). Hand-written config JSON beside it (`code-rules.json`,
  `.changeset/config.json`) is left as written too; that costs nothing.
- **Captured bytes** (`**/fixtures/**` of scraped HTML or recorded JSON) and folders that are not
  code (an experiments tree, an archived `docs/`) are added per repo, with a comment.
- The scripts stay unscoped (`vp check --fix`, `vp lint`); scoping them to `apps packages tools`
  also works, but the root config files then go unformatted and a new top-level folder is missed.
- Ignored paths stay ignored when named: `vp fmt .agents/x.md` formats nothing ("all matched
  files may have been excluded"), and the hooks pass `--no-error-on-unmatched-pattern`.

## The CI contract

CI is opt-in: most repos push for backup only. A repo that runs it (e.g. stock-vibes) runs
exactly these lines, in this order, and nothing else, so any CI script
(GitHub Actions or another) is these lines plus setting up Node and uv:

```sh
yarn install --immutable   # fails if yarn.lock would change (locks are never stale: dependencies.md)
uv sync --locked           # fails if uv.lock is stale; --frozen would skip that check
yarn fmt:check             # format check, fixes nothing
yarn lint                  # linters, fixes nothing (vp lint also reports TS type errors)
yarn check                 # the gate: adds types (ty) and the repo rules
yarn test                  # the fast tier
yarn test:slow             # the slow tier; its tests skip what the runner lacks (test-doctor skill)
yarn build                 # only where the repo has a build
yarn test:e2e              # only where an app has e2e tests; after the browser install
```

A repo with e2e tests installs the browsers after the installs, one line per app:
`yarn workspace <app> exec playwright install --with-deps chromium`. E2E runs last: it is the
slowest step, and each app's Playwright `webServer` builds and serves the app itself.

`fmt:check` and `lint` run on their own first so a red job names what failed; `check` repeats
them, which costs seconds. A repo drops the lines it has no tool for (no Python: no `uv sync`;
no build: no `build`) and adds none. Extra checks a repo has (e.g. a `check:workspaces`
over each workspace's own `check`) go inside its `check`, not as CI lines. The release workflow is
not CI: it is the publish skill's changesets action, and `release:destinations` is the one root
script outside this table that the contract allows (the registry step).

**Every root script, in CI:**

- exits non-zero on any failure, and zero otherwise (`test:slow:py`'s `test $? -eq 5` turns
  pytest's "no tests collected" into a pass);
- asks nothing: no prompts, no confirmations, no `--interactive`;
- starts no watcher or long-lived server: `vp test` runs once when `CI` is set or there is no
  terminal; `test:e2e`'s server is started and stopped by Playwright on its own port; `dev` is
  never part of CI;
- writes nothing outside the repo or `.local/`, apart from the package managers' own caches
  (Yarn's, uv's), and changes no tracked file: no lockfile, no formatting.

**What the commit hooks run.** The hooks (`packages/git-hooks`) format the staged files, then run
`check` and `test` in parallel within their time budget, and surface rather than block
(toolchain skill, Git hooks and versions). `check` already contains `fmt:check` and `lint`, so the hooks add
no gate for them: a tree whose hooks are green passes CI's `fmt:check`, `lint`, `check` and
`test`. CI adds only the installs, `test:slow`, `build` and `test:e2e`, the parts too slow for a commit.

**Shared tools and other repos' packages.** A runner cannot resolve a `portal:` link to a
local checkout: not vibes-repo's tools, not another repo's package. A repo that runs CI keeps
`main` free of links (cross-repo skill) and installs `@heygrady/*` from GitHub Packages with
`YARN_NPM_AUTH_TOKEN` set in the job's `env` (`secrets.GITHUB_TOKEN` for its own packages; a
`read:packages` token for another repo's private ones; toolchain `references/sharing.md`).
vibes-repo's tools reach such a repo only once they are published.

**Links between repos** are not root scripts: `yarn repo-doctor link <path>`, `pin <name>` and
`links` are the one verb set for both languages (`cross-repo` skill).

**Caching.** Every run installs the same locked dependencies, so the downloads are cached.
`yarn install --immutable` and `uv sync --locked` check whatever a cache restores against the
locks, so a stale cache costs time, never correctness. Measured on one repo's CI (stock-vibes,
2026-11-07):

| Cache | How | Saves |
| --- | --- | --- |
| Yarn's package archives (about 100 MB) | `setup-node` with `cache: yarn` | the downloads; the big one |
| uv's wheels and its Python | `setup-uv` with `enable-cache: true` (keyed on `uv.lock`) | the downloads |
| the installed `node_modules` and `.yarn/install-state.gz` | `actions/cache`, keyed on `.node-version`, `.yarnrc.yml`, `yarn.lock` | Yarn's link step: about 5 s, minus about 4 s to restore |

The `.venv` is not cached: uv builds it from its cache in well under a second. What is left after
caching is the work itself (e.g. a pytest suite that takes 7 s on 14 cores and 30-50 s
on the runner's 4): make the fast tier fast (test-doctor skill) rather than reach for more caches.

A GitHub Actions job, as a reference (e.g. stock-vibes' `ci.yml`):

```yaml
name: CI
on:
  pull_request:
  push: { branches: [main] }
permissions: { contents: read }
concurrency: { group: "${{ github.workflow }}-${{ github.ref }}", cancel-in-progress: true }
env:
  # read:packages classic token for another repo's private packages (gh-repo skill);
  # secrets.GITHUB_TOKEN when the repo installs only its own.
  YARN_NPM_AUTH_TOKEN: ${{ secrets.HEYGRADY_TOKEN }}
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with: { node-version-file: .node-version, cache: yarn }
      - uses: astral-sh/setup-uv@v10.3.3
        with: { enable-cache: true }
      - uses: actions/cache@v6.1.0
        with:
          path: |
            node_modules
            */*/node_modules
            .yarn/install-state.gz
          key: node-modules-${{ runner.os }}-${{ hashFiles('.node-version', '.yarnrc.yml', 'yarn.lock') }}
      - run: yarn install --immutable
      - run: uv sync --locked
      - run: yarn fmt:check
      - run: yarn lint
      - run: yarn check
      - run: yarn test
      - run: yarn test:slow
      - run: yarn build
      - run: yarn workspace @scope/site exec playwright install --with-deps chromium
      - run: yarn test:e2e
```

- **No Corepack, when `yarnPath` is committed.** The repo commits its Yarn release (`yarnPath`
  in `.yarnrc.yml`), so the runner's `yarn` hands off to it and needs no `corepack enable`. A
  repo with `packageManager: yarn@4` and no committed
  `yarnPath` needs `corepack enable` before `actions/setup-node` with `cache: yarn`, or setup-node
  dies on the runner's global Yarn 1.22 (e.g. tecmo's first PR).
- **Pin actions to a release** (`@v7`, `@v10.3.3`) at least a week old, as the dependency age
  gate does for packages.
- `*/*/node_modules` covers workspaces that keep their own (`installConfig.hoistingLimits`).

A repo with a Deno-exception package (WebGPU) adds `- uses: denoland/setup-deno@v2` after the
installs, for that package's `test` script; nothing else in CI calls Deno.

## One package, one file, one test

Run everything from the repo root (no `cd`), so every tool finds the root config.

| You want                    | TypeScript (vitest through Vite+)               | Python (pytest through uv)                  |
| --------------------------- | ----------------------------------------------- | ------------------------------------------- |
| one test                    | `yarn test:ts packages/x/tests/a.test.ts -t "name"` | `yarn test:py packages/x/tests/test_a.py::test_name` |
| tests matching a name       | `yarn test:ts -t "pattern"`                     | `yarn test:py -k "pattern"`                 |
| one file                    | `yarn test:ts packages/x/tests/a.test.ts`       | `yarn test:py packages/x/tests/test_a.py`   |
| one package                 | `yarn test:ts packages/x`                       | `yarn test:py packages/x`                   |
| what changed since a ref    | `yarn test:ts --changed` (or `--changed main`)  | `yarn test:py packages/x` for each changed package |
| tests related to some files | `yarn vp test related src/a.ts`                 | (no equivalent; run the package)            |
| the last failures           | (vitest reruns failures first by default)       | `yarn test:py --lf`; `--sw` steps through   |
| watch while editing         | `yarn vp test watch packages/x`                 | (none; rerun with `--lf`)                   |
| the whole repo              | `yarn test`                                     | `yarn test`                                 |

Arguments after `yarn test:ts` and `yarn test:py` go straight to `vp test` and `pytest`; after
`yarn test` they would reach only the last command, so pass them to a part. While editing, run
the focused form; `yarn test` is for the finish, and the commit hook runs it anyway. A
changed-only plugin for pytest (`pytest-testmon`, `pytest-picked`) is not worth its upkeep: a
package's tests run in seconds, and pytest's `--lf` covers the edit loop.

## Running a package's command

One recommended form per language, from the repo root:

| Language | Recommended                                  | For many packages                                     |
| -------- | -------------------------------------------- | ----------------------------------------------------- |
| TS       | `yarn workspace @scope/foo run <script>`     | `yarn workspaces foreach -A --exclude . run <script>` |
| Python   | `uv run pytest packages/foo` (tests), `uv run --package foo <cli>` (its command) | `uv run pytest` (every member) |

**Why these win.**

- `yarn workspace @scope/foo run <script>` runs the script the package itself declares, in its
  folder, with its bins on the `PATH`; it is what the root's own fan-outs call, so one package
  and every package are the same command. Keep the `run`: `yarn workspace x <name>` also works,
  but a Yarn command of the same name (`pack`, `version`, `info`) wins over the script. A missing
  script fails loudly ("Couldn't find a script").
- `yarn workspaces foreach -A --exclude . run <script>` runs it in each workspace that declares
  it, skipping the rest (mind the colon trap, Root scripts); add `-p` for parallel, `-t` for
  dependency order, `--since=main -R` for what changed.
- Python members have no scripts, and the uv workspace shares one `.venv` and the root's pytest,
  ruff and ty config, so the honest call is the tool with the package's path:
  `uv run pytest packages/foo` (the same as `yarn test:py packages/foo`). From the root, pytest
  finds the root `pyproject.toml` (a member's `pyproject.toml` with no `[tool.pytest]` table is
  passed over). `uv run --package foo` adds nothing for tests: it only makes sure foo and its
  dependencies are synced into the same `.venv` (inexact, so nothing is removed) before running
  the command in the current folder. Use it to run a member's own command (`[project.scripts]`)
  or a module (`uv run --package foo python -m foo.x`), where it says whose command it is.

**The alternatives, and when.** `yarn vp run @scope/foo#<script>` (Vite+'s task runner: caching,
`--filter "@scope/foo..."` to take its dependencies too) when you want those; it is not the fan-out
form, since `vp run` fails when no package has the task and `-r` includes the root. `cd` into
the package and `yarn <script>` is the same as the recommended form, but the rest of this
contract runs from the root. `uv run --directory packages/foo ...` changes the working folder,
which is what a test must not depend on (test-doctor skill).

| You want                       | Node workspace                                            | uv member                                 |
| ------------------------------ | --------------------------------------------------------- | ----------------------------------------- |
| run one package's script       | `yarn workspace @scope/x run build`                       | `uv run --package x <cmd>`                |
| its tests                      | `yarn test:ts packages/x`                                 | `uv run pytest packages/x`                |
| its slow or e2e gate           | `yarn workspace @scope/x run test:slow` (or `test:e2e`)   | `uv run pytest -m slow packages/x`        |
| a script across every package  | `yarn workspaces foreach -Apt --exclude . run build`      | `uv build --all-packages`                 |
| only packages changed since main | `yarn workspaces foreach --since=main -Rpt run build`   | —                                         |
| a package and its dependencies | `yarn vp run --filter "@scope/x..." build`                | `uv sync --package x`                     |
| build a wheel or tarball       | `yarn workspace @scope/x pack` (or `vp pack`)             | `uv build --package x`                    |
| run its CLI                    | `yarn <bin>` (a root devDependency)                       | `uv run <script>` (`[project.scripts]`)   |
| lint or check one package      | `yarn lint:ts packages/x`, `yarn vp check packages/x`     | `yarn lint:py packages/x`, `uv run ty check packages/x` |
| a Deno-exception package's tests | `yarn workspace @scope/x run test` (its script runs `deno test`) | —                                 |

`yarn vp ...` and a global `vp` both use the repo's pinned Vite+.

## Apps

`build`, `dev` and `test` mean more for an app than for a library, so an app maps its
framework's own commands onto the repo names in its `package.json` and changes nothing else.

| Repo name | Library                    | Astro app (`apps/site`)                     | API app (`apps/api`, FastAPI)                  |
| --------- | -------------------------- | ------------------------------------------- | ---------------------------------------------- |
| `build`   | `vp pack` (published only) | `astro build`: the static site or server bundle, assets, to `dist/` | none, or an image or wheel (`uv build --package api`) |
| `dev`     | `vp pack --watch`          | `astro dev`: dev server with reload         | `uv run uvicorn api.main:app --reload`, in the root `dev:py` |
| `check`   | root `vp check`            | `astro check` (types in `.astro` files), as the app's `check` | root ruff and ty                       |
| `test`    | root `vp test`             | root `vp test` for its modules in `tests/`  | root pytest with FastAPI's `TestClient`        |
| `test:e2e` | —                         | `playwright test`: `e2e/*.spec.ts` against a build it serves on its own port (test-doctor skill) | — |
| `preview` | —                          | `astro preview`: serve the built site       | —                                              |

**One app instead of the whole repo:**

- Node app: `yarn workspace @scope/site run dev` (or `build`, `preview`, `test:e2e`), or
  `yarn vp run @scope/site#dev`; its dependencies' watch builds too:
  `yarn vp run --filter "@scope/site..." dev`.
- Python app: `uv run --package api uvicorn api.main:app --reload --port 8000`, or the root
  part, `yarn dev:py`.
- The whole stack: `yarn dev`.

## Who owns the dev server

This is a policy for a shared resource, not a hard block.

**The operator owns the dev server.** The person running the session starts `yarn dev`, or one
app's dev command, in their own terminal, and starts, restarts and stops it. They are glad to:
if you need it running, restarted, or on another port, ask, and say why. If you are blocked on
it (it is down, stale, or wedged), tell the operator rather than working around it.

**Prove things with tests, not by driving the dev server.** Unit and integration tests first;
for an app, an e2e test (Playwright for Astro, `yarn workspace <app> run test:e2e`) shows the page
works. Its Playwright `webServer` builds the app and serves it on the app's own e2e port with
`reuseExistingServer: false`, so it never attaches to, restarts or races the operator's dev
server (test-doctor skill, `references/tiers.md`, E2E). A small e2e smoke test is the usual
way to show the app is healthy without running a dev server yourself. The Vite+ and Astro
rigs are solid: in normal work the dev server needs no fiddling, so trust it.

**Debugging the dev server itself** is the allowed exception. Ask the operator to stop theirs,
or offer to stop it for them, then run it yourself for as long as the debugging takes. When it
is fixed and you are moving on, stop yours and hand it back: tell the operator to start it again.

Commands that start and stop within themselves are always fine: `yarn build`, a test run, a
preview started, checked and stopped in one command.

## The package contract

What a workspace provides to plug into the root commands:

- **Nothing, for a library used from source.** Its tests are under `tests/` and its code under
  `src/`; the root `vp check`, `vp test`, `ruff`, `ty` and `pytest` find them through the root
  config. No `test` or `check` script is needed, and none should restate the root's.
- **`build`**, when it has build output: an app, or a library published to a registry
  (`vp pack`). The root `build` finds it by name.
- **`dev`**, when it runs: an app's dev server (`astro dev`, `vite`), or a buildable library's
  watch build (`vp pack --watch`), so `yarn dev` keeps its dependents current.
- **`check`**, only for a checker the root cannot run (an app's `astro check`); the root runs
  every workspace `check` through `"check:workspaces": "yarn workspaces foreach -A --exclude . run check"`.
- **`test:slow`**, only when it has slow tests with a stated need (test-doctor skill): it runs
  them from the root, `SLOW_TESTS=1 vp test run --root ../.. <dir>/`. The root `test:slow:ts`
  fans out to it. A uv member marks them `@pytest.mark.slow` instead.
- **`test:e2e`**, for an app with e2e tests: `playwright test`, with `playwright.config.ts` and
  `e2e/` beside it (test-doctor skill). The root `test:e2e` fans out to it.
- **`test`**, only for a runner the root cannot run: the **Deno exception**. A package that needs
  WebGPU, or another web API Deno has and Node lacks, keeps its own `deno.json` beside its
  `package.json` and runs its tests with `"test": "deno test -A"`. The root adds
  `"test:workspaces": "yarn workspaces foreach -A --exclude . run test"` to `test`, and excludes
  that package from `vp test` in the root `vite.config.ts` (`test.exclude`). Its README says
  which API it needs. Nothing else in the repo uses Deno; a `deno.json` with no `package.json` is
  a legacy layout to migrate (pkg-doctor's `deno-only` warning).
- **A uv member** has no scripts: the root runs its checks and tests, `[project.scripts]` names
  its CLI, and a server it hosts is started by the root `dev:py`.

Which dependencies a package declares itself and which the root holds, and the Yarn-to-uv
translation: [dependencies.md](dependencies.md).

`pkg-doctor` checks the manifest side; `code-rules`' `agents-md` rule fails an `AGENTS.md`
that names a `yarn` script (or, in a legacy repo, a `deno task`) that does not exist.

## Scripts and tasks: what earns a name

A root script is a promise every agent can rely on, so the root holds the contract above and
little else. A list of root tasks is not documentation: a name with no doc says neither what a
command does nor why it exists, and it outlives the work it was made for. The policy is docs.

- **The root** holds the contract (and its `:part`s) plus a few repo commands that are
  cross-cutting and earn a name beyond convenience (installing the hooks, a machine-headroom
  check). Each is listed in AGENTS.md's scripts slot with one line; `code-rules`' `root-scripts`
  rule fails any other root script or task.
- **A tool's own commands are documented where its code lives**: its README, `docs/run.md`, or
  `docs/<feature>.md` (the repo's `docs/` for a cross-cutting one). The doc says what the command
  does, why it exists, and the exact call, written as the ecosystem's convention, not as a root
  alias: `yarn workspace <pkg> run <script>` or `vp run <pkg>#<script>`,
  `uv run --package <pkg> <cli>`, or the file itself (`node tools/x/src/cli.ts`,
  `uv run python -m x.y`). A workspace may keep its own scripts or tasks for the calls it runs
  often.
- **A one-off or an experiment** runs by direct call and gets no task. Its call goes in the
  ticket or report that ran it.
- **Retiring a task** means deleting it, once nothing current names it (other scripts, code,
  AGENTS.md, docs, skills, hooks, CI, open tickets and tracks, recent logs). Write the doc line
  first when the command is still wanted; git keeps the rest, so no "deprecated" alias stays.
- **When to review:** each agents-doctor and package-doctor pass, and adoption. A legacy repo
  inventories its tasks (what each runs, whether the target exists, last touch, who names it,
  who owns it), deletes the dead ones and duplicates, records the rest in the code-rules
  baseline, and burns them down by workspace, each owning track confirming what stays.

## A legacy Deno-first repo

There is no supported Yarn-less layout. A legacy Deno-first repo (a root `deno.json` with
`deno task`s) migrates: a root `package.json` with the contract above, Vite+ for format, lint,
types and tests, its members on `package.json`, and Deno kept only in the packages that need a
web API Node lacks. Until then loose mode (code-rules and pkg-doctor) reads its `deno.json`
files, and `vibes-hooks install --runner node` runs its hooks.

**When lint moves from `deno lint` to `vp lint`:** `deno lint` reaches only workspace members;
oxlint reaches every TS file, so expect findings deno never saw. Turn on deno's recommended rules
that oxlint's correctness category lacks (e.g. tecmo's `vite.config.ts` has the list:
`no-explicit-any`, `ban-ts-comment`, `no-var`, `prefer-const`, `require-await`...) so nothing
regresses, and baseline what `--fix` cannot fix ([lint-baseline.md](lint-baseline.md)). Do not take
`unicorn/no-useless-spread`'s fix on typed arrays: `[...u8.slice()]` to `u8.slice()` turns an array
into a `Uint8Array`. The reformat itself is a repo job: [reformat.md](reformat.md).
