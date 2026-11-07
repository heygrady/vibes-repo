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
- Run tools through the repo: `yarn <bin>` or `yarn workspace <name> <script>` for node, `uv run
  <cmd>` for Python. That way you get the repo's pinned versions and config.
- New package: `yarn new` if the repo has it, otherwise "Adding a workspace" below.

## Layout

```text
apps/       runnable things: web apps, services, CLIs that compose domains
packages/   libraries, one domain each (code-organization skill)
tools/      repo tooling and job CLIs; apps and packages don't import them
.local/     gitignored: cache/, scratch/, data/ (below)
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
- Workspaces: `"workspaces": ["apps/*", "packages/*", "tools/*"]` in the root `package.json`.
- **Packages are used from source:** `exports` points at `./src/index.ts`; use `.ts` import
  extensions and erasable syntax only (no enums, namespaces or parameter properties), so Node and
  Vite run the same files with no build. Only a package published to a registry builds
  (`vp pack` to `dist/`, swapped in through `publishConfig.exports`).
- Each TS workspace lists `vite-plus` and `typescript` as its own devDependencies when it has its
  own scripts (Yarn only exposes a workspace's own bins).
- Reach tools through Yarn (`yarn <bin>`, `yarn workspace <name> <script>`); `npx` may fetch a
  different version with none of the repo's config.

## Deno, the exception

No root `deno.json`, no `deno task`s, no `check:deno` or `lint:deno`: `vp check` type-checks and
lints the TS. Deno is kept only by a package that needs a web API Node lacks (WebGPU first: Deno
runs WebGPU code under plain tests). That package keeps its own `deno.json` beside its
`package.json`, and its `package.json` `test` script calls Deno (`"test": "deno test -A"`), so it
still plugs into `yarn test` and `yarn workspaces foreach`. Its README says why. A `deno.json`
with no `package.json` is legacy (pkg-doctor warns `deno-only`): migrate it to a `package.json`.

## CLIs

Command-line tools use **gunshi** (TS) and **cyclopts** (Python): a route table in the entry,
one module per command, `--help` and `--version` for free, strict flags, exit codes 0/1/2.
`pkg-doctor new ts-cli|py-cli` scaffolds one. Why these two, and the shape: the `cli-feature`
skill.

## Python: uv, ruff, ty, pytest

- One uv workspace at the root, Python pinned by `.python-version`. Members are listed
  **explicitly** in `[tool.uv.workspace].members` (globs would catch node folders), and each is
  also a root dependency with `{ workspace = true }` in `[tool.uv.sources]`, so `uv sync` installs
  them all. The root itself is `package = false`.
- Each member: `pyproject.toml`, code in `src/<module>/`, tests in `tests/` (see Tests), build backend
  `uv_build`.
- Ruff (lint and format), ty (types) and pytest are root dev dependencies
  (`[dependency-groups].dev`). Shared settings in the root `pyproject.toml`: line length 100,
  `--import-mode=importlib` for pytest, `.archive`, `.devnotes`, `.local`, `node_modules` excluded.
- Run Python through uv (`uv run pytest`, `uv run python -m <module>`) and add dependencies with
  `uv add`: a bare `python` or `pip install` lands outside the workspace's environment.

## Tests

One place, every workspace, both languages: a `tests/` folder at the workspace root that mirrors
`src/`. `src/foo/bar.ts` is tested in `tests/foo/bar.test.ts`; `src/<module>/foo/bar.py` in
`tests/foo/test_bar.py`. Shared fixtures sit beside the tests (`tests/fixtures.ts`,
`tests/conftest.py`). Not `test/`, `__tests__/` or next to the code: tests next to the code end
up on the export path and in builds, and one consistent place is easiest for every agent to find.
Python tests import the package by name. `pkg-doctor fix` moves stray tests into `tests/`.

## Docs

Each workspace has a `docs/` folder that mirrors `src/` the same way, where there is something to
say: `src/foo/index.ts` is described in `docs/foo.md`, `src/foo/bar.ts` in `docs/foo/bar.md`. It
says what the code does and how it is supposed to work, in the domain's words; the tests check it
(`test-doctor` skill). The workspace `README.md` says what it owns and links into `docs/`.

## Git hooks

Every repo on this standard runs `vibes-hooks` (`packages/git-hooks`): `yarn vibes-hooks install`
once per clone writes `.githooks/` (committed) and sets `core.hooksPath`. The policy:

- **Fast.** The gates are the root `check` and fast `test` scripts (`check` covers `fmt:check`
  and `lint`, so they are not gates of their own), run in parallel within a time budget
  (60 s), and once per working tree, so a pass of many commits checks once. The slow tier never
  runs in a hook (`test-tiers` skill).
- **Quiet.** One line per gate: `✓ check 4.2s` and its warning counts, or `✗ check failed`, the
  error lines and the log path. The full output stays in `.git/vibes-hooks/<gate>.log`.
- **Formats for you.** Staged files are formatted, and the formatting follows the commit as
  `style(<scope>): format`. Formatting is always safe.
- **Keeps the changesets.** In a repo with `.changeset/`, a bumping commit is followed by
  `chore(<folder>): update changeset` (Versions, below).
- **Surfaces, does not block.** Red work is committed and reported; the agent committing reads
  the lines and fixes the easy things (work-loop triage). A repo can opt into blocking with
  `"block": true` in `vibes-hooks.json`.

`VIBES_HOOKS=off git commit ...` skips the hooks for the rare commit that needs it.

## Versions

Nobody picks version numbers: conventional commits decide them, lerna-style, and changesets
holds them until the `publish` skill applies them (`packages/publish`, `vibes-publish`).

| Commit                                             | Bump                              |
| -------------------------------------------------- | --------------------------------- |
| `feat`                                             | minor                             |
| `fix`, `perf`, `revert`                            | patch                             |
| `!` or a `BREAKING CHANGE:` footer, any type       | major; **minor below 1.0.0**      |
| `docs refactor test chore style build ci`          | none: nothing a consumer runs changed |

The first version from 0.0.0 is 0.1.0; 1.0.0 is chosen (a hand-written changeset), never
automatic. A commit counts for every package folder it touches. A repo opts in with
`.changeset/config.json`; then post-commit keeps `.changeset/<folder>.md` (node) or
`.changeset/python/<folder>.md` (uv) listing that package's bumping commits since its last
version (tag `<folder>@<version>`, else the commit that set it), as a
`chore(<folder>): update changeset` follow-up commit. Detail: `packages/publish/docs/`.

## Root commands

Every repo has the same root scripts, with `:ts` and `:py` parts where it has both languages;
below the root, the native patterns of Yarn, Vite+, uv, vitest and pytest. The contract, the
focused-test recipes and what a package provides: [references/commands.md](references/commands.md).

| Command          | What it does                                                            |
| ---------------- | ----------------------------------------------------------------------- |
| `yarn && uv sync`| install node deps, then Python deps and every workspace member          |
| `yarn fmt`       | fix everything auto-fixable (`vp check --fix`, `ruff check --fix`, `ruff format`) |
| `yarn fmt:check` | the format check alone, fixing nothing (`vp fmt --check`, `ruff format --check`) |
| `yarn lint`      | the linters alone, fixing nothing (`vp lint`, `ruff check`)             |
| `yarn check`     | the gate: `vp check`, ruff, `ty check`, then code-rules and pkg-doctor  |
| `yarn test`      | the fast tier, both languages; `yarn test:slow` the slow tier (`test-tiers` skill) |
| `yarn build`     | every workspace's `build`, in dependency order                          |
| `yarn dev`       | the app stack and the watch builds of its packages                      |

`yarn check` and `yarn test` are the work loop's step 3; `check` contains `fmt:check` and
`lint`. A repo that runs CI runs the CI contract, a fixed list of these commands
(references/commands.md, The CI contract). Names follow the ecosystem conventions (Vite+,
Deno, Cargo, then Yarn, uv, ty, ruff, tsc); following Deno's names does not put Deno in the stack.
**The operator owns dev servers**: ask when you
need one started or restarted, prove behavior with tests and e2e, and take one over only to
debug it, handing it back after (references/commands.md, Who owns the dev server).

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

| Where                                   | What                                      | Rule                                        |
| --------------------------------------- | ----------------------------------------- | ------------------------------------------- |
| `.local/cache/<tool-or-source>/`        | re-downloadable or recomputable           | delete any time                             |
| `.local/scratch/<track>/<YYMMDD>-<slug>/` | throwaway session output                | expires; never cited as a source            |
| `.local/data/<dataset>/` + `README.md`  | dev datasets                              | README says how to rebuild it               |
| `.archive/` (symlink)                   | bulk or cold data on another drive        | code fails when the drive is absent         |

Nothing loose at the `.local` root or in the repo tree. Files over 1 MB are not committed.

## Sharing across repos

- Skills and standards: symlinks to vibes-repo (its `docs/adopting.md`).
- **TS packages** follow Yarn's conventions and stay compatible with `yarn pack`/`yarn npm publish`
  and `yarn link`. Inside the repo, internal dependencies are `"workspace:*"` (pack and publish
  rewrite it to the real version; pkg-doctor's `node-internal-dep` requires it), so a shared
  package depends on another shared package normally, not as an optional peer. A customer uses
  them with `yarn link --private <path>` (a `portal:` resolution in `resolutions` plus a `"*"`
  devDependency). A linked package's own `workspace:*` descriptor resolves through the
  customer's `resolutions` entry for the dependency, so **link a package together with
  everything it depends on** (git-hooks needs publish); linking one alone fails with
  `Workspace not found`. Verified with a scratch customer (`yarn install`, then importing the
  linked package).
- **Python packages** follow uv's conventions. Inside a repo: `[tool.uv.sources] x = { workspace
  = true }` (and `dependencies = ["x"]`). Across repos for local development: a path source,
  `x = { path = "../other/packages/x", editable = true }`. Published: from an index, by version.
  No shared Python package exists yet, so no code is written for this.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
