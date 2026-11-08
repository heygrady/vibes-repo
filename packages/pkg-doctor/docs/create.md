# new: workspaces on policy from the start

`planWorkspace(root, kind, dir, description)` works out a workspace without writing it;
`createWorkspace` writes it and registers it. `pkg-doctor new` is the command for both
([run.md](run.md)).

- **Named like its siblings** (`names.ts`): the prefix most existing workspaces of the same
  language put before their folder name (`@text-geometry/` for node, none for `block-store`).
  With no siblings, node falls back to `@<root package name>/`.
- **Built like its siblings:** a Python one copies a sibling's `[build-system]` (and hatch's
  `packages = ["src/<module>"]`) and the root's `requires-python`; with no Python sibling,
  `uv_build`.
- **Refuses** a folder that already exists.

| Kind     | Files (`src/templates/<kind>.ts`)                                                    | Registers |
| -------- | ------------------------------------------------------------------------------------- | --------- |
| `ts`     | `package.json` (exports `./src/index.ts`; a published library: `publishConfig`, `files`, `build`), `vite.config.ts`, `src/index.ts` + one module, a test, README, `docs/<leaf>.md` | — |
| `py`     | `pyproject.toml`, `src/<module>/__init__.py`, a test, README, `docs/<leaf>.md`       | uv: member, root dependency, uv source |
| `ts-cli` | `package.json` (bin `<leaf>` at `./src/cli.ts`, gunshi; published like `ts`), `vite.config.ts`, `src/cli.ts` (routes + `main`), `src/commands/hello.ts`, `src/greet.ts`, `tests/cli.test.ts`, README, `docs/run.md` | root devDependency `"<name>": "workspace:*"` (Yarn runs only the root's own bins) |
| `py-cli` | `pyproject.toml` (cyclopts, `[project.scripts] <leaf> = "<module>.cli:main"`), `cli.py` (routes), `commands/hello.py`, `greet.py`, `tests/conftest.py` + `test_cli.py`, README, `docs/run.md` | uv, as `py` |

TS workspaces are made as published libraries, never `"private": true` (publish skill, `references/contract.md`; the `publish` rule): a `publishConfig` for GitHub Packages, `files`, `"build": "vp pack"` and a `vite.config.ts` that packs `src/index.ts` (and `src/cli.ts` for a CLI). `repository` is copied from the root manifest when it has one. An app is made by hand and gets `"private": true`.

The CLI entry text is `cliEntry()` in `templates/ts-cli.ts`, the same entry vibes-repo's own CLIs
use (cli-feature skill); generated tests drive the command in-process. A skeleton is a start:
`hello` and `greet` are there to be replaced. Every kind's README has a "What's here" section
listing the generated exports or commands, one line each (`readme()` in `templates/context.ts`).
