# The command contract

One set of names at the root of every repo, and the native tools for everything narrower. The
root scripts are a promise: an agent that knows one vibes-style repo knows the commands of all
of them. Below the root there are no wrappers: Yarn, Vite+, uv, vitest and pytest already have
good patterns for one package, one file and one test, and those are what we teach.

**The goal: names follow the ecosystem.** When a word needs a meaning (`check`, `lint`, `fmt`,
`build`, `test`, `dev`), take it from the tools, in this order: **Vite+**, then **Deno**, then
**Cargo**, then **Yarn, uv, ty, ruff and tsc**. They already broadly agree; the order settles the
rest. So `fmt` (vp, deno, cargo; uv says `format`), `check` as the gate (`vp check` runs
format, lint and types; `deno check` and `cargo check` and `ty check` and `tsc --noEmit` are the
type half), `lint` for the linter alone (`vp lint`, `deno lint`, clippy, `ruff check`), `test`
run once (`vp test`), `build` and `dev` as Vite+ means them.

## Root scripts

| Script       | Means, at repo scope                                                                 |
| ------------ | ------------------------------------------------------------------------------------ |
| `yarn fmt`   | Fix everything auto-fixable: format and lint fixes, both languages. Always safe.      |
| `yarn check` | The gate: format check, lint, types, then the repo rules (code-rules, pkg-doctor).   |
| `yarn test`  | The fast tier, every workspace, both languages. What the commit hook runs.           |
| `yarn test:slow` | The slow tier (test-tiers skill).                                                |
| `yarn build` | Build every workspace that has a `build` script, in dependency order.                |
| `yarn dev`   | Start the app stack, plus the watch build of any buildable package (`dev` scripts).  |

A repo with no apps has no `dev`; a repo with nothing to build has no `build`. Nothing else is
promised at the root: a repo-specific script (`check:deno`, `ocr:batch`) is named
`<standard name>:<part>` when it is part of a standard one, and anything else by its domain.

**Language parts.** Each standard script is the sum of `:ts` and `:py` parts where the repo has
both languages, so you can choose: `yarn test:py`, `yarn check:ts`, `yarn build:ts`. Other parts
follow the same shape: `check:deno`, `check:rules`, `check:packages`, `check:workspaces`.

```json
"fmt": "yarn fmt:ts && yarn fmt:py",
"fmt:ts": "vp check --fix",
"fmt:py": "uv run ruff check --fix && uv run ruff format",
"check": "yarn check:ts && yarn check:py && yarn check:rules && yarn check:packages",
"check:ts": "vp check",
"check:py": "uv run ruff check && uv run ruff format --check && uv run ty check",
"check:rules": "code-rules",
"check:packages": "pkg-doctor",
"test": "yarn test:ts && yarn test:py",
"test:ts": "vp test",
"test:py": "uv run pytest",
"test:slow": "SLOW_TESTS=1 vp test run --passWithNoTests && (uv run pytest -m slow || test $? -eq 5)",
"build": "yarn workspaces foreach -Apt --exclude . run build",
"dev": "yarn workspaces foreach -Api --exclude . run dev"
```

A one-language repo drops the parts (`"test": "vp test"`). `--exclude .` keeps the root's own
script out of the loop. A Python app's server has no package script to call, so the root names
it: `"dev": "concurrently -n ts,py \"yarn dev:ts\" \"yarn dev:py\""`, with `dev:py` running
`uv run uvicorn <module>:app --reload`.

There is no root `lint`: `check` is the one gate, and the linter alone is `yarn vp lint` or
`uv run ruff check`. Do not add aliases (`format`, `lint`, `test:fast`) beside the standard
names; one name per meaning is what makes the promise worth having.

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

## Per-package calling patterns

| You want                       | Node workspace                                            | uv member                                 |
| ------------------------------ | --------------------------------------------------------- | ----------------------------------------- |
| run one package's script       | `yarn workspace @scope/x build`                           | `uv run --package x <cmd>`                |
| the same, through Vite+        | `yarn vp run @scope/x#build`                              | —                                         |
| a script across every package  | `yarn workspaces foreach -Apt --exclude . run build`      | `uv build --all-packages`                 |
| only packages changed since main | `yarn workspaces foreach --since=main -Rpt run build`   | —                                         |
| a package and its dependencies | `yarn vp run --filter "@scope/x..." build`                | `uv sync --package x`                     |
| build a wheel or tarball       | `yarn workspace @scope/x pack` (or `vp pack`)             | `uv build --package x`                    |
| run its CLI                    | `yarn <bin>` (a root devDependency)                       | `uv run <script>` (`[project.scripts]`)   |
| lint or check one package      | `yarn vp check packages/x`, `yarn vp lint packages/x`     | `uv run ruff check packages/x`, `uv run ty check packages/x` |
| Deno member                    | `deno check packages/x`, `deno lint packages/x`           | —                                         |

`yarn vp ...` and a global `vp` both use the repo's pinned Vite+.

## Apps

`build`, `dev` and `test` mean more for an app than for a library, so an app maps its
framework's own commands onto the repo names in its `package.json` and changes nothing else.

| Repo name | Library                    | Astro app (`apps/site`)                     | API app (`apps/api`, FastAPI)                  |
| --------- | -------------------------- | ------------------------------------------- | ---------------------------------------------- |
| `build`   | `vp pack` (published only) | `astro build`: the static site or server bundle, assets, to `dist/` | none, or an image or wheel (`uv build --package api`) |
| `dev`     | `vp pack --watch`          | `astro dev`: dev server with reload         | `uv run uvicorn api.main:app --reload`, in the root `dev:py` |
| `check`   | root `vp check`            | `astro check` (types in `.astro` files), as the app's `check` | root ruff and ty                       |
| `test`    | root `vp test`             | root `vp test` for its modules; browser tests are their own `test:e2e` | root pytest with FastAPI's `TestClient` |
| `preview` | —                          | `astro preview`: serve the built site       | —                                              |

**One app instead of the whole repo:**

- Node app: `yarn workspace @scope/site dev` (or `build`, `preview`), or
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
for an app, an e2e test (Playwright for Astro) shows the page works. A small e2e smoke test is
the usual way to show the dev stack is healthy without running it yourself. The Vite+ and Astro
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
- **A uv member** has no scripts: the root runs its checks and tests, `[project.scripts]` names
  its CLI, and a server it hosts is started by the root `dev:py`.

`pkg-doctor` checks the manifest side; `code-rules`' `agents-md` rule fails an `AGENTS.md`
that names a `yarn` script or `deno task` that does not exist.

## A repo without Yarn

A Deno-first repo keeps the same names as `deno task`s: `fmt`, `check`, `test`, `test:slow`,
`build`, `dev`, with `:py` parts through uv (`"check:py": "uv run ruff check && uv run ty check"`).
