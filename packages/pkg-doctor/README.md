# pkg-doctor

Workspace policy for Yarn + uv hybrid monorepos, in the spirit of manypkg: every folder under
`apps/`, `packages/` and `tools/` is one node or one Python workspace, registered where its tool
looks, laid out the same way. The `package-doctor` and `package-create` skills say how to use it.

```sh
pkg-doctor [check] [<dir>...]   # findings for the repo, or only those folders; exit 1 on errors
pkg-doctor fix [<dir>...]       # apply the fixable ones, list what is left
pkg-doctor new py tools/x -d "what it owns"   # a new workspace, named and built like its siblings
pkg-doctor new ts packages/y -d "what it owns"
```

| Rule                 | Severity | Fixable | What                                                              |
| -------------------- | -------- | ------- | ----------------------------------------------------------------- |
| `manifest`           | error    | no      | no manifest, or both `package.json` and `pyproject.toml`          |
| `yarn-workspace`     | error    | no      | not covered by the root `workspaces` globs                        |
| `uv-member`          | error    | yes     | missing from (or stale in) `[tool.uv.workspace].members`          |
| `uv-root-dependency` | error    | yes     | not a root dependency, so `uv sync` skips it                      |
| `uv-source`          | error    | yes     | no `{ workspace = true }` in `[tool.uv.sources]`                  |
| `node-esm`           | error    | yes     | `package.json` without `"type": "module"`                         |
| `node-internal-dep`  | error    | yes     | a dependency on another workspace not written `workspace:*`       |
| `python-layout`      | warning  | no      | no `src/<module>/__init__.py`                                     |
| `python-build`       | error    | no      | no `[build-system]` and not `[tool.uv] package = false`           |
| `python-virtual`     | warning  | no      | a virtual member: fine for scripts, not for a package             |
| `python-requires`    | warning  | no      | no `requires-python`                                              |
| `node-exports`       | warning  | no      | `exports "."` is not `./src/index.ts` (packages and tools)        |
| `node-entry`         | warning  | no      | no `src/index.ts` (packages and tools)                            |
| `tests-layout`       | warning  | yes     | test files outside `tests/` (in `test/`, `__tests__/` or `src/`); fix moves them, mirroring `src/`, and rewrites relative TS imports |
| `tests`, `readme`    | warning  | no      | no `tests/`, no `README.md`                                       |
| `docs`               | warning  | no      | no `docs/` (mirrors `src/`, the spec the tests check)             |

Ownership-map rows and import boundaries are code-rules' job. New names copy the prefix the
repo's other workspaces put before their folder name; a new Python package copies a sibling's
build backend and the root's `requires-python`.

## Layout

- `src/check.ts`, `src/rules/`: one file per family of rules (`manifest`, `registration`,
  `python`, `node`).
- `src/fix.ts`, `src/register.ts`: the fixes; `src/create.ts`, `src/names.ts`: `new`.
- `src/toml.ts`: just enough TOML; `src/workspaces.ts`: finding workspace folders.
