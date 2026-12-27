# new: workspaces on policy from the start

`planWorkspace(root, kind, dir, description)` works out a workspace without writing it;
`createWorkspace` writes it and registers it. `pkg-doctor new` is the command for both
([run.md](run.md)).

- **Named like its siblings** (`names.ts`): the prefix most existing workspaces of the same
  language put before their folder name (`@vibes-repo-example/` for node, none for `block-store`).
  With no siblings, node falls back to `@<root package name>/`.
- **Built like its siblings:** a Python one copies a sibling's `[build-system]` (and hatch's
  `packages = ["src/<module>"]`) and the root's `requires-python`; with no Python sibling,
  `uv_build`.
- **Refuses** a folder that already exists.
- **Records its kind** in the manifest the kind lives in (`package.json` `"vibes": { "kind": ... }`,
  pyproject `[tool.vibes] kind`), whatever the template writes, so the kind outlives `new`
  ([kinds.md](kinds.md)). The kinds come from the registry, `src/kinds/registry.ts`: those with a
  template (`make`) are the ones `new` can make.

| Kind     | Files (`src/templates/<kind>.ts`)                                                    | Registers |
| -------- | ------------------------------------------------------------------------------------- | --------- |
| `ts`     | `package.json` (exports `./src/index.ts`; a published library: `publishConfig`, `files`, `build`), `vite.config.ts`, `src/index.ts` + one module, a test, README, `docs/<leaf>.md` | — |
| `py`     | `pyproject.toml`, `src/<module>/__init__.py`, a test, README, `docs/<leaf>.md`       | uv: member, root dependency, uv source |
| `ts-cli` | `package.json` (bin `<leaf>` at `./src/cli.ts`, gunshi; published like `ts`), `vite.config.ts`, `src/cli.ts` (routes + `main`), `src/commands/hello.ts`, `src/greet.ts`, `tests/cli.test.ts`, README, `docs/run.md` | root devDependency `"<name>": "workspace:*"` (Yarn runs only the root's own bins) |
| `py-cli` | `pyproject.toml` (cyclopts, `[project.scripts] <leaf> = "<module>.cli:main"`), `cli.py` (routes), `commands/hello.py`, `greet.py`, `tests/conftest.py` + `test_cli.py`, README, `docs/run.md` | uv, as `py` |
| `py-model-package` | `pyproject.toml` (depends on `rig-core`, a git source pinned to the newest `rig-core@x.y.z` tag, read from the model-hosting repo checkout; always the uv build backend), `src/<module>/__init__.py` (the stable interface: `__all__` names the contract types, `read_layer`, `registry`), `features/contract.py`, `features/registry.py`, `tests/test_interface.py` + `tests/features/`, README, `docs/<leaf>.md` (parts table, features table), `docs/contract.md`, `docs/registry.md` | uv, as `py` |
| `py-store` | `pyproject.toml` (cyclopts, duckdb pinned, pyarrow, `vibes-store`: a workspace source inside vibes-repo, else a git source pinned to the newest `store@x.y.z` tag read from the vibes-repo checkout; the `[project.scripts]` entry), `datasets.py` + `products.py` (the two contracts), `toy.py` (a stand-in source), `reader.py`, `catalog.py`, `store.py`, `cli.py` + `commands/{status,verify,publish}.py`, `tests/` (products, reader, store, conformance, boundary, CLI), README, `docs/{overview,datasets,reader,run}.md` | uv, as `py` |

TS workspaces are made as published libraries, never `"private": true` (publish skill, `references/contract.md`; the `publish` rule): a `publishConfig` for GitHub Packages, `files`, `"build": "vp pack"` and a `vite.config.ts` that packs `src/index.ts` (and `src/cli.ts` for a CLI). `repository` is copied from the root manifest when it has one. An app is made by hand and gets `"private": true`.

The CLI entry text is `cliEntry()` in `templates/ts-cli.ts`, the same entry vibes-repo's own CLIs
use (cli-feature skill); generated tests drive the command in-process. A skeleton is a start:
`hello` and `greet` are there to be replaced. Every kind's README has a "What's here" section
listing the generated exports or commands, one line each (`readme()` in `templates/context.ts`).

`py-model-package` (`templates/py-model-package.ts`) makes a model package on the doctrine in vibes-package
`docs/domains.md`: a stable main interface and `features/` for the model's parts. Only the parts a
model has on day one exist (contract, registry); the others (policy, labels, miner, dataset,
trainer, eval, annotator, service) are rows in the generated parts table marked absent, and arrive
as `features/<part>.py` with their first real code and test. `features/registry.py` wraps rig-core's
registry (`current`, `promote`, `rollback`) and states the asset backend contract rig-core
implements (`AssetBackend`, `Retention`, `plan_prune`; versioned datasets, weights and layers across
the local, archive and remote tiers). The template's tests render it into a healthy repo and assert
the tree, the interface names and that it is on policy; the generated package's own tests are
fast and need no model or data. The `rig-core` source is a path link while repos link
(cross-repo skill); `repo-doctor pin rig-core` switches it. In the model-hosting repo itself, change it to
`{ workspace = true }`.

`py-store` (`templates/py-store*.ts`) makes a data store on the vibes-store skill and
vibes-repo `.devnotes/projects/07-store-policy/py-store-design.md`: a `py-cli` plus the contracts
and the parts every store shares, runnable and passing on day one with a toy dataset (`readings`)
the owner replaces. Its library is `vibes-store`: versions, manifests and the SQLite catalog are the
library's, never hand-written. The reader (`reader.py`) is a template copy of a data workbench's
market-store's `scan.py` (pyarrow for one file, DuckDB for many, columns and filters pushed down) and
the boundary scanner (`tests/test_boundary.py`) is the template's own copy; each moves into
`vibes-store` when a second store uses it, and the stores delete their copies. The catalog is
SQLite; `docs/overview.md` says when to swap to Postgres or a domain table. Left out on purpose:
names, pins, a remote tier, a fetch log, `migrate`, `backfill`, `retire`, `checkout`, thresholds.
The repo's `docs/storage.md` row is printed by `new` (a kind's `after` lines), never written.
The template's fast tests render it and check the tree, the vibes-store source and policy; a slow
test (`tests/py-store.slow.test.ts`, `yarn workspace @heygrady/pkg-doctor test:slow`) generates a
store into a temp repo and runs its own tests with `uv sync` and `pytest`. Generated imports of
the package itself sit in the third-party block in `tests/` (ruff cannot tell it is first party
there); a repo with `known-first-party` set runs `yarn fmt` once.
