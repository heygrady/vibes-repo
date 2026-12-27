# Dependencies: who declares what

The one home for where a dependency belongs, how Yarn's workspace contract reads in uv, and
the lock rule. The owner, 2026-11-07: **"Packages own their deps and tooling"** (as in, e.g.,
neat-js: a package declares its contract, its dependencies and the scripts it runs), and **"Never
have an out of date lock."** Vite+ moves the workspace-level build tools and their config to the
root; we follow that division. Repo-root things go in the root manifest, package things in the
package. Linking across repos: the `cross-repo` skill and [sharing.md](sharing.md) (the mechanics);
the scripts a package provides: [commands.md](commands.md), The package contract.

## Package level and root level

| Package level (`<dir>/package.json`, `<dir>/pyproject.toml`) | Root level (`package.json`, `pyproject.toml`, `.yarnrc.yml`) |
| --- | --- |
| What its code imports at runtime: `dependencies`, `[project].dependencies` | Vite+ (`vite-plus`), `typescript` and `@types/node` for the root `vp`, and `vite.config.ts` |
| Its own TS dev deps (a test helper, `@playwright/test`), and `vite-plus` and `typescript` when it has its own scripts (Yarn exposes only a workspace's own bins) | The Python dev group: ruff, ty, pytest, and **every test-only Python dependency** (below) |
| Its own `[tool.uv.sources]`: path, git and index sources, cross-repo links (`repo-doctor link` and `uv add --package <m> --editable <path>` write them here) | Workspace registration: Yarn's `workspaces` globs; uv's `members`, a `{ workspace = true }` source each, and a root dependency each when the root has a `[project]` |
| Scripts for what the root cannot run (`build`, `dev`, `check`, `test:slow`, `test:e2e`) | The root scripts (the command contract) and the bins of workspace CLIs (`"<cli>": "workspace:*"` devDependencies) |
| | Shared tool settings (ruff, pytest, ty), and what the tools read only at the root: Yarn `resolutions` and `catalog`, uv `constraint-dependencies`, `override-dependencies` and `[[tool.uv.index]]` |
| | A source two or more members share: one root line for all of them |

- **Wrong level** is a root dependency or source that one member uses (or none). It works,
  because members inherit the root's sources, so it hides (e.g. `example-legacy`'s `span-models` put its
  `rig-core` link at the root and the lock went stale). Move it into the member, then lock.
- **A member's own source wins** over the root's for that member, and two members that
  disagree on one package fail the lock ("conflicting URLs"). A package one member declares
  with a source and another declares bare resolves through the first, until the first drops
  it: the second member declares the source too, or the line moves to the root.
- **Test-only Python deps go in the root dev group.** A member's `[dependency-groups].dev` is
  locked, but the root `uv sync` installs only the root's groups, and being exact it removes the
  member's again (it installs with `uv sync --package <m>` or `--all-packages`). One `.venv`
  runs every member's tests, so the root holds what they need. TS has no such gap: `yarn`
  installs every workspace's devDependencies.
- **A virtual root** (no root `[project]`) syncs every member and takes their extras
  (`uv sync --extra <x>`); a root with a `[project]` syncs only its dependencies and refuses
  an extra it does not define. Do not add a root `[project]` to a virtual root to satisfy a
  check (pkg-doctor no longer asks one for root dependencies). A member's extra that the dev
  env needs but its release runtime must not gets a root dependency group
  (e.g. `miner = ["example-legacy-span-models[miner]"]`).

## Yarn and uv, one contract

One contract, written once, in each tool's words:

| | Yarn (TS workspaces) | uv (Python workspace) |
| --- | --- | --- |
| a runtime dependency | `dependencies`: `yarn workspace <name> add <pkg>` | `[project].dependencies`: `uv add --package <m> <pkg>` |
| a dev dependency | `devDependencies`: `yarn workspace <name> add -D <pkg>` | the root `[dependency-groups].dev`: `uv add --dev <pkg>` (above) |
| another workspace | `"<name>": "workspace:*"` | `"<m>"` in dependencies, `<m> = { workspace = true }` in `[tool.uv.sources]` |
| a local link (active development) | `yarn link <path>`: a `portal:` in the root `resolutions` (Yarn reads resolutions only at the root) | an editable path source in the declaring member: `<pkg> = { path = "<relative to the member>", editable = true }` |
| a published package from another repo | `^<version>` from GitHub Packages | a git source at the `<folder>@<version>` tag (`subdirectory`), in the member |
| force one version everywhere | `resolutions` (root) | `[tool.uv] override-dependencies` (root only; a member's is ignored) |
| one shared range | `"<pkg>": "catalog:"`, the range in `.yarnrc.yml` `catalog:` | `[tool.uv] constraint-dependencies` (root only): bounds what is resolved, declares nothing, so each member still declares the package |
| lock | `yarn` | `uv lock` |
| install | `yarn` | `uv sync` (exact: it removes what the default set does not name; `--inexact` or `--extra <x>` keep extras) |
| is the lock current? | `yarn install --immutable` (YN0028 when not) | `uv lock --check` (the same as `--locked`; `--check-exists` is `--frozen`) |
| CI install | `yarn install --immutable` | `uv sync --locked` |
| a CLI | `bin`, and `"<name>": "workspace:*"` in the root devDependencies | `[project.scripts]`, run with `uv run <cli>` |

## Locks are never stale

- **The change that edits a manifest updates its lock**, in the same commit: `yarn` after a
  `package.json` change, `uv lock` after a `pyproject.toml` change, online if it must
  (`uv lock --offline` resolves only what the cache holds; a new package needs the network).
- Tools that edit manifests run the lock themselves: `repo-doctor link` (`uv lock`, then
  `uv sync --inexact`), `pin` (`uv lock --upgrade-package`), `fix` after a uv registration
  (`uv lock`; `--no-sync` prints it instead).
- **Checking is offline and quick**: a current `uv.lock` passes `uv lock --check --offline` in
  milliseconds even with an empty cache, and a stale one fails; `yarn install --immutable
  --mode=skip-build` with `YARN_ENABLE_NETWORK=0` takes about 0.4 s and fails YN0028 (or YN0080
  when it would need new metadata). Its link step brings `node_modules` in line with the lock,
  as `yarn` would; it changes no tracked file.

## The lint

`pkg-doctor` warns, never fails, on what this page rules out: `dependency-level` (wrong
level), `lock-stale`, `python-source-build` (a package with prebuilt files for other Pythons and none
for the repo's, which every fresh install would compile), and the orphans `dependency-unused` and `dependency-undeclared`
(depcheck-style, for TS and for Python: imports against each member's declared dependencies,
import names mapped to distributions through the installed metadata). Orphan checks have
false positives (a CLI-only tool, a type-only package, a plugin a config loads, code run in
another environment), so each repo keeps calibrated exceptions with their reasons in
`pkg-doctor.json`, `dependencies.exceptions`: the exceptions make the contract explicit. The
rules, the matching and the file's shape: pkg-doctor `docs/dependencies.md`.

Checked with uv 0.13.7 and Yarn 4.18.1 (2026-11-07) in temp projects: member and root
sources, precedence and the conflict, member dev groups and `uv sync`, member constraints
and overrides ignored, `uv add --package <m> --editable` writing the member, a member source
naming a root index, `uv lock --check --offline` on current and stale locks, virtual roots
and extras, `catalog:`, and `yarn install --immutable` offline.
