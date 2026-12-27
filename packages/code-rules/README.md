# code-rules

The mechanical checks behind the `code-organization` skill: file size, entry files, folder shapes,
import boundaries, dependency direction and the ownership map, for TypeScript (Node or Deno) and
Python workspaces under `apps/`, `packages/`, `tools/` and `templates/`. Ported from a GitHub-mode data workbench.

```sh
yarn check:rules                 # "code rules: ok", or each finding with its rule and severity
code-rules --staged              # only the staged files (the pre-commit gate)
code-rules baseline --init       # a legacy repo: record today's debt once; then only new work fails
code-rules baseline --adopt <rule>  # a new pattern rule: record its offenders once
```

| Rule                   | Severity        | What                                                                     |
| ---------------------- | --------------- | ------------------------------------------------------------------------ |
| `file-size`            | warning / error | over 300 lines warns; over 500 fails, unless `code-rules.json` records why |
| `import-boundary`      | error           | relative or deep imports into another workspace; importing an undeclared workspace |
| `dependency-direction` | error           | a package depending on an app or tool; dependency cycles                 |
| `re-exports`           | warning         | `export *`, code in an entry file, re-exports outside entry files        |
| `single-module-folder` | warning         | a folder wrapping one module in an index                                 |
| `bucket-name`          | warning         | `utils`, `helpers`, `common`... names a container, not a domain          |
| `ownership-map`        | warning         | a workspace with no row in the ownership map                             |
| `main-guard`           | warning         | a `bin` file or `[project.scripts]` module with no `import.meta.main` / `if __name__ == "__main__":` guard, whatever the kind; a workspace whose recorded kind is `*-cli` with no entry in its manifest |
| `test-sys-path` | error | Python test code (`test_*.py`, `*_test.py`, `conftest.py`, files under `tests/`) that edits `sys.path`; a `sys.path` line inside a string (a child-process script) is not an edit |
| `agents-md`            | error / warning | an AGENTS.md naming a `yarn` script, `deno task` or link that does not exist; over budget (150 root, 60 nested); a nested one with no `CLAUDE.md` beside it |
| `root-scripts`         | error           | a root `package.json` script or `deno.json` task outside the command contract (or a part of one, `check:py`) that the root AGENTS.md does not list |
| `root-fanout`          | error / warning | a root `test:slow` or `test:e2e` fan-out to a colon script no workspace declares (it recurses: error), or one that runs a test runner itself (warning) |
| `config`               | error / warning | a broken `off` entry, pattern rule or baseline; an `off` whose ticket has closed |
| *(a pattern rule)*     | error / warning | the repo's own rules, declared in `code-rules.json` `patterns`: a regex over a glob, each match a finding on the shared baseline; they replace "only shrinks" allowlist guard tests ([docs/patterns.md](docs/patterns.md)) |

A workspace is a folder with `package.json`, `pyproject.toml` or `deno.json` (a Deno member:
`exports`, subpaths included, is its public surface, `mod.ts` may be its entry, and its imports
are its dependency list). A folder there with no manifest is still checked file by file.
Git-ignored files are skipped.

## Using it in a repo

```sh
yarn link ~/projects/vibes-repo/packages/code-rules
```

Then `"check:rules": "code-rules"` in the root `package.json`, added to `check`. A repo without
Yarn runs it by path: `node ~/projects/vibes-repo/packages/code-rules/src/cli.ts`. It checks the
directory it runs in. Optional `code-rules.json` at the repo root:

```json
{
  "ownershipDoc": "AGENTS.md",
  "sizeExemptions": { "packages/x/src/big.ts": { "max": 650, "reason": "one solver loop" } },
  "patterns": [{ "name": "archive-literal", "files": ["packages/**/*.ts"], "match": "[\"']\\.archive/", "message": "use archivePath()" }]
}
```

Without `ownershipDoc` the map is looked for in `docs/code-organization.md`, then `AGENTS.md`; with neither, the hint names `AGENTS.md`.

**Legacy repos** add a baseline that only shrinks, `off` entries (each with a reason and a
ticket) and `--changed`/`--staged`: [docs/loose-mode.md](docs/loose-mode.md). With neither a
baseline nor `off`, it is strict mode.

## Layout

- `src/check.ts`: `scanRepo`/`checkRepo(root)` run every rule; `src/loose.ts` applies `off`, the
  baseline and the change (`src/off.ts`, `src/baseline.ts`, `src/changed.ts`, `src/glob.ts`;
  pkg-doctor uses the same ones); `src/config.ts` reads `code-rules.json`.
- `src/cli.ts` (gunshi) and `src/commands/`: `check` and `baseline` ([docs/run.md](docs/run.md)).
- `src/rules/`: one file per rule (`size`, `entry-files`, `folders`, `imports`, `dependencies`,
  `ownership`...); `patterns.ts` reads and runs the declared pattern rules; `names.ts` lists the
  built-in rule names.
- `src/workspaces.ts`, `src/sources.ts`, `src/syntax.ts`: finding workspaces, their files and
  their imports.
