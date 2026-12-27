---
name: toolchain
description: The portable monorepo rigging used across vibes-style repos - Vite+ (vp) for TypeScript format/lint/type-check/test, Yarn 4 workspaces, a uv workspace for Python with ruff, ty and pytest, the apps/packages/tools layout, root commands, adding a workspace, and the .local/.archive storage layout. Use when setting up or changing a repo's toolchain, adding a TS or Python workspace, wiring the root commands (fmt, lint, check, test, build, dev) or a package's scripts, writing a CI job, running one test or one package, or when a check or test command misbehaves.
---

# Toolchain

One layout and one set of commands for TypeScript and Python in the same repo: **Vite+, then
Yarn, then uv**. A repo's `AGENTS.md` lists where it differs (versions, a build backend). Deno is
not part of the stack: it is a per-package exception (Deno, the exception, below).

## The happy path

- New machine or fresh clone: `yarn && uv sync`, then `yarn check && yarn test`.
- While working: the focused test for what you are editing (`yarn test:ts packages/x`,
  `yarn test:py packages/x/tests/test_a.py::test_b`), `yarn fmt` whenever you like (always
  safe), and `yarn check && yarn test` before you finish.
- Run tools through the repo: `yarn <bin>` or `yarn workspace <name> run <script>` for node, `uv run
  <cmd>` for Python. That way you get the repo's pinned versions and config.
- New package: `yarn new` if the repo has it, otherwise "Adding a workspace" below.

## Layout

```text
apps/       runnable things: web apps, services, CLIs that compose domains
packages/   libraries, one domain each (code-organization skill)
tools/      repo tooling and job CLIs; apps and packages don't import them
.local/     gitignored: cache/, scratch/, data/ (below)
.operator/  gitignored but its README: the operator's drop folder, shared with agents (below)
.archive    gitignored symlink to bulk storage on another drive, when the repo needs one
```

Every folder under `apps/`, `packages/` and `tools/` is **either** a node workspace
(`package.json`) **or** a uv workspace member (`pyproject.toml`). One manifest per folder keeps
each tool sure of what it owns.

## TypeScript: Vite+ and Yarn

- Node pinned by `.node-version`, Yarn 4 by `package.json#packageManager`; both supplied by the
  Vite+ global CLI (`vp env current` shows them; global tools via `vp install -g <pkg>`). Yarn uses
  `node_modules` (`nodeLinker: node-modules` in `.yarnrc.yml`).
- Vite+ (`vp`) formats (oxfmt), lints and type-checks (oxlint, type-aware), tests (vitest) and
  packs libraries. Config lives in the root `vite.config.ts`. Tests import from `vite-plus/test`.
  Its ignore patterns keep `vp fmt` and `vp lint` off the skill links (`.agents/`, `.claude/`)
  and data JSON (references/formatter-scope.md, What vp fmt and vp lint reach). A whole-tree reformat
  is a repo job with its own recipe: [references/reformat.md](references/reformat.md).
- Workspaces: `"workspaces": ["apps/*", "packages/*", "tools/*"]` in the root `package.json`.
- **Packages are used from source:** `exports` points at `./src/index.ts`; use `.ts` import
  extensions and erasable syntax only (no enums, namespaces or parameter properties), so Node and
  Vite run the same files with no build. Only a package published to a registry builds
  (`vp pack` to `dist/`, swapped in through `publishConfig.exports`).
- Each TS workspace lists `vite-plus` and `typescript` as its own devDependencies when it has its
  own scripts (Yarn only exposes a workspace's own bins).
- Reach tools through Yarn (`yarn <bin>`, `yarn workspace <name> run <script>`); `npx` may fetch a
  different version with none of the repo's config.

## Deno, the exception

No root `deno.json`, no `deno task`s, no `check:deno` or `lint:deno`: `vp check` type-checks and
lints the TS. Deno is kept only by a package that needs a web API Node lacks (WebGPU first: Deno
runs WebGPU code under plain tests). That package keeps its own `deno.json` beside its
`package.json`, and its `package.json` `test` script calls Deno (`"test": "deno test -A"`), so it
still plugs into `yarn test` and `yarn workspaces foreach`. Its README says why. A `deno.json`
with no `package.json` is legacy (pkg-doctor warns `deno-only`): migrate it to a `package.json`.

The agent shell is zsh, which does not word-split: `F=$(git diff --name-only); tool $F` passes one
argument. Pipe file lists through `xargs`, or use `${=F}`. To check that a module or a CLI entry
loads, use the type checker, not an import or a run (`code-organization`, "Moving code").

## CLIs

Command-line tools use **gunshi** (TS) and **cyclopts** (Python): a route table in the entry,
one module per command, `--help` and `--version` for free, strict flags, exit codes 0/1/2.
`pkg-doctor new ts-cli|py-cli` scaffolds one. Why these two, and the shape: the `cli-feature`
skill.

## Codemods: ast-grep

Structural search and rewrite go through **ast-grep** (`ast-grep`, alias `sg`; TS, TSX, Python and
more), not regex `sed`: patterns match syntax, so comments, strings and formatting do not fool
them. A rewrite is a dry run first (`ast-grep run -l ts -p 'Deno.test($NAME, $FN)' -r 'test($NAME,
$FN)' <paths>` prints the diff), then `-U` applies it; `--json=stream | wc -l` counts matches.
Ad hoc, the machine's install is fine (`brew install ast-grep`); a repeatable migration commits its
rules (`sgconfig.yml` and a rules folder, or the commands in a script) beside the code that owns
the migration and adds `@ast-grep/cli` as a root devDependency, so it runs as `yarn ast-grep` in
any clone. Rewrites that need types or cross-file context (what a symbol resolves to) use the
compiler API (ts-morph) instead. Format after either (`yarn fmt`).

## Python: uv, ruff, ty, pytest

- **Python version** (owner, 2026-12-04): new repos start on the newest bugfix release (3.15);
  existing repos move up from 3.12 (security fixes only), to 3.15 where tests pass, 3.14 if a
  dependency lags. A dependency lags when it has no prebuilt wheel for the new Python: uv then
  compiles it from source, silently (DuckDB took 22 minutes of every CI run in `example-workbench` on
  3.15, 2026-12-05), and tests still pass. `yarn check` warns from the lock file
  (`python-source-build`): take that warning before the move, not after. `.python-version` is the one pin.
  A package other repos use declares
  `requires-python = ">=3.13"` (SPEC 0: three years of releases), never an upper cap
  (pkg-doctor `python-requires` warns); the root's value is what scaffolds copy, so it is the
  floor too, and ruff `target-version` and ty `python-version` follow it.
- One uv workspace at the root, Python pinned by `.python-version`. Members are listed
  **explicitly** in `[tool.uv.workspace].members` (globs would catch node folders), each with
  `{ workspace = true }` in `[tool.uv.sources]`, and, when the root has a `[project]`, as a root
  dependency, so `uv sync` installs them all (a virtual root, with no `[project]`, installs every
  member anyway). The root itself is `package = false`.
- **Packages own their dependencies**: what a member imports is in its own `pyproject.toml`
  (and its own sources, cross-repo links included); the root holds the tooling and the members.
  The rule, the Yarn-to-uv table and "never a stale lock": [references/dependencies.md](references/dependencies.md).
- **`uv sync` is exact:** it removes whatever the lock's default set does not name, extras
  included, from the shared `.venv`, under every agent using it. A repo whose `.venv` carries
  extras (`pkg[gpu]`) names them every time (`uv sync --extra gpu`, or `--all-extras`), puts them
  in `default-groups`, or syncs with `--inexact`, which only adds; its AGENTS.md says which.
- Each member: `pyproject.toml`, code in `src/<module>/`, tests in `tests/` (see Tests), build backend
  `uv_build`.
- Ruff (lint and format), ty (types), pytest and any test-only package are root dev
  dependencies (`[dependency-groups].dev`): the root `uv sync` never installs a member's groups. Shared settings in the root `pyproject.toml`: line length 100,
  `--import-mode=importlib` for pytest, `.archive`, `.devnotes`, `.local`, `node_modules` excluded.
- Run Python through uv (`uv run pytest`, `uv run python -m <module>`) and add dependencies with
  `uv add`: a bare `python` or `pip install` lands outside the workspace's environment.

## Tests

One place, every workspace, both languages: a `tests/` folder at the workspace root that mirrors
`src/`. `src/foo/bar.ts` is tested in `tests/foo/bar.test.ts`; `src/<module>/foo/bar.py` in
`tests/foo/test_bar.py`. Shared fixtures sit beside the tests (`tests/fixtures.ts`,
`tests/conftest.py`). Not `test/`, `__tests__/` or next to the code: tests next to the code end
up on the export path and in builds, and one consistent place is easiest for every agent to find.
Python tests import the package by name. `pkg-doctor fix --rule tests-layout` moves stray tests into `tests/`.
An app's browser tests are the one exception: `e2e/*.spec.ts` beside `tests/`, run by Playwright
through the app's `test:e2e` (`test-doctor` skill, Tiers). One package's command, from the root:
`yarn workspace @scope/x run <script>`, `uv run pytest packages/x` (references/commands.md,
Running a package's command).

## Docs

Each workspace has a `docs/` folder that mirrors `src/` the same way, where there is something to
say: `src/foo/index.ts` is described in `docs/foo.md`, `src/foo/bar.ts` in `docs/foo/bar.md`. It
says what the code does and how it is supposed to work, in the domain's words; the tests check it
(`test-doctor` skill). The workspace `README.md` says what it owns and links into `docs/`.

## Git hooks and versions

Every repo on this standard runs `vibes-hooks`: `yarn vibes-hooks install` once per clone. Hooks
are fast, quiet, format staged files for you, surface red rather than block (the commit-msg check is the exception: it
blocks a header that is not strict Conventional Commits); `VIBES_HOOKS=off git commit ...` skips
them. Conventional commits decide versions, read from git when `vibes-publish` runs; nothing is
kept between commits ([ADR 0003](../../docs/decisions/0003-versions-from-git-history.md)). The
policy, the bump table and the override files: [references/hooks-and-versions.md](references/hooks-and-versions.md).

## Editor: Zed

Every repo commits a per-project `.zed/settings.json`, copied from vibes-repo-example (new repos get
it from the template). It sets `"terminal": { "detect_venv": "off" }` so a Zed terminal never exports
a stray `VIRTUAL_ENV` into multi-repo sessions (everything runs through `uv run`), formats and lints
with `oxfmt` (reading `./vite.config.ts`) and `oxlint`, types TS with `typescript-ls`, and serves
Python with `ty` and `ruff`; Biome, Prettier, ESLint and the pyright family are off. Drop the `astro`
extension in repos without Astro.

## Root commands

Every repo has the same root scripts, with `:ts` and `:py` parts where it has both languages;
below the root, the native patterns of Yarn, Vite+, uv, vitest and pytest. The contract, the
focused-test recipes and what a package provides: [references/commands.md](references/commands.md);
CI: [references/ci.md](references/ci.md); formatter scope: [references/formatter-scope.md](references/formatter-scope.md);
apps and the dev server: [references/apps.md](references/apps.md).

| Command          | What it does                                                            |
| ---------------- | ----------------------------------------------------------------------- |
| `yarn && uv sync`| install node deps, then Python deps and every workspace member          |
| `yarn fmt`       | fix everything auto-fixable (`vp check --fix`, `ruff check --fix`, `ruff format`) |
| `yarn fmt:check` | the format check alone, fixing nothing (`vp fmt --check`, `ruff format --check`) |
| `yarn lint`      | the linters alone, fixing nothing (`vp lint`, `ruff check`)             |
| `yarn check`     | the gate: `vp check`, ruff, `ty check`, then code-rules and pkg-doctor  |
| `yarn test`      | the fast tier, both languages; `yarn test:slow` and `yarn test:e2e` fan out to the packages that declare them (`test-doctor` skill, Tiers) |
| `yarn build`     | every workspace's `build`, in dependency order                          |
| `yarn dev`       | the app stack and the watch builds of its packages                      |

`yarn check` and `yarn test` are the work loop's step 3; `check` contains `fmt:check` and
`lint`. A repo that runs CI runs the CI contract, a fixed list of these commands
(references/ci.md, The CI contract). Names follow the ecosystem conventions (Vite+,
Deno, Cargo, then Yarn, uv, ty, ruff, tsc); following Deno's names does not put Deno in the stack.
**The operator owns dev servers**: ask when you
need one started or restarted, prove behavior with tests and e2e, and take one over only to
debug it, handing it back after (references/apps.md, Who owns the dev server).

## Adding a workspace

- Use the repo's scaffold if it has one (`yarn new <template> <dir>/<name>`).
- TS: folder with `package.json` (name `@<scope>/<name>`, `"type": "module"`,
  `exports: "./src/index.ts"`), `src/index.ts`, `tests/*.test.ts`, `docs/`. Then `yarn`.
  A tool with a `bin` also goes in the root's devDependencies as `"<name>": "workspace:*"`:
  Yarn runs only the bins of the root's own dependencies, so that is what makes `yarn <bin>`
  work (`pkg-doctor new ts-cli` does it).
- Python: folder with `pyproject.toml` (`uv_build`), `src/<module>/__init__.py`, `tests/`, `docs/`. Add it to
  the root's `members`, `dependencies` and `[tool.uv.sources]`, then `uv sync`.
- Add its row to the ownership map (code-organization skill).

## Local storage

`.local/` (cache, scratch, dev data), `.operator/` (what the operator drops for agents) and
`.archive/` (a link to another drive), nothing loose in the repo tree, nothing over 1 MB
committed, no images or data in `.devnotes/` (`repo-doctor check` enforces both). The layout, where each kind of file goes, the
operator folder's lifecycle, and the three safety rules (resolve a link before writing through
it, an unmounted drive is a blocker, verify a copy before deleting its source):
[references/storage.md](references/storage.md).

## Repo config: vibes.json

One root `vibes.json` (with `"$schema": "./node_modules/@heygrady/vibes-config/vibes.schema.json"`)
holds the decisions about the repo that live nowhere else: kind, visibility, publishing,
deployment targets, the environment classes it supports, shared-resource admission, the archive
root, and the index other skills read (model packages). It points at natural homes (Vite+
config, `package.json`, `pyproject.toml`, `uv.lock`, tsconfig, Slurm) and never copies them;
`pkg-doctor` validates it. Sections, classes and an example:
[references/vibes-config.md](references/vibes-config.md).

## Sharing across repos

Skills and standards are symlinks to vibes-repo (repo-create `references/adopting.md`). Packages
cross repos linked while you develop (`yarn link`; a uv editable path source) and published once stable
(GitHub Packages for TS, the `.yarnrc.yml` `npmScopes` block in every repo; a git source pinned
to the version tag for Python). The recipes, registry setup, auth and traps:
[references/sharing.md](references/sharing.md); when to link or publish: the `cross-repo` skill.
Every repo and machine also holds third-party versions back 7 days against supply-chain attacks,
our own routed scopes exempt (references/sharing.md, The age gate).

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
