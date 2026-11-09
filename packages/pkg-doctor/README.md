# pkg-doctor

Workspace policy for Yarn + uv hybrid monorepos, in the spirit of manypkg: every folder under
`apps/`, `packages/` and `tools/` is one node or one Python workspace, registered where its tool
looks, laid out the same way. The `package-doctor` and `package-create` skills say how to use it.

```sh
pkg-doctor [check] [<dir>...]   # findings for the repo, or only those folders; exit 1 on errors
pkg-doctor fix [<dir>...]       # apply what the shown errors need (then uv lock), list what is left
pkg-doctor fix --dry-run        # what it would fix; changes nothing
pkg-doctor fix --rule uv-member # only that rule (repeatable; any uv-* is the whole uv registration)
pkg-doctor fix --all            # also the fixable warnings (tests-layout moves files: a repo job)
pkg-doctor baseline --init      # a legacy repo: record today's debt once; then only new work fails
pkg-doctor new py tools/x -d "what it owns"   # a new workspace, named and built like its siblings
pkg-doctor new ts packages/y -d "what it owns"
pkg-doctor new ts-cli tools/z -d "what it does"   # a CLI tool (gunshi; py-cli: cyclopts)
pkg-doctor new ts packages/y -d "..." --dry-run   # the files it would write; writes nothing
pkg-doctor new --list           # the kinds it can make (ts, py, ts-cli, py-cli) and what each gets
pkg-doctor gh                    # the repo's GitHub side, read-only: auth, settings, rulesets, Actions, secrets (--json, --repo)
pkg-doctor storage               # the storage doctor, read-only: .local and .archive assets against records and docs/storage.md (--json)
pkg-doctor new-repo ~/projects/acme --name acme --keep ts,py   # a new repo from text-geometry
pkg-doctor link ~/projects/other/packages/rig-core   # use another repo's package (into the member that declares it)
pkg-doctor link ~/projects/other/packages/rig-core --to packages/x   # ... when none declares it yet
pkg-doctor pin rig-core          # switch to the portable form (unlink is the same command)
pkg-doctor links                 # what this repo takes from other repos, linked and pinned
pkg-doctor rename packages/x     # its published name, @heygrady/<repo>-x, on a first cross-repo customer
```

The storage doctor: [docs/storage.md](docs/storage.md) (disk-upkeep skill). The GitHub doctor: [docs/gh.md](docs/gh.md) (gh-repo skill). Links between repos, both languages: [docs/links.md](docs/links.md) (cross-repo skill).

| Rule                 | Severity | Fixable | What                                                              |
| -------------------- | -------- | ------- | ----------------------------------------------------------------- |
| `manifest`           | error    | no      | no manifest, or `pyproject.toml` beside `package.json` or `deno.json` |
| `folder-name`        | error    | no      | a workspace folder name used twice across apps/, packages/ and tools/ (the folder is the tag `<folder>@<version>`, the changeset and the commit scope; rename, a repo job) |
| `yarn-workspace`     | error    | no      | not covered by the root `workspaces` globs                        |
| `uv-member`          | error    | yes     | missing from (or stale in) `[tool.uv.workspace].members`          |
| `uv-root-dependency` | error    | yes     | not a root dependency, so `uv sync` skips it (only a root with a `[project]`: a virtual root syncs every member) |
| `uv-source`          | error    | yes     | no `{ workspace = true }` in `[tool.uv.sources]`                  |
| `node-esm`           | error    | yes     | `package.json` without `"type": "module"`                         |
| `node-internal-dep`  | error    | yes     | a dependency on another workspace not written `workspace:*`       |
| `python-layout`      | warning  | no      | no `src/<module>/__init__.py`                                     |
| `python-build`       | error    | no      | no `[build-system]` and not `[tool.uv] package = false`           |
| `python-virtual`     | warning  | no      | a virtual member: fine for scripts, not for a package             |
| `python-requires`    | warning  | no      | no `requires-python`                                              |
| `node-exports`       | warning  | no      | `exports "."` is not `./src/index.ts` (packages and tools)        |
| `node-entry`         | warning  | no      | no `src/index.ts` (packages and tools)                            |
| `deno-only`          | warning  | no      | `deno.json` with no `package.json`: migrate; Deno is a per-package exception |
| `tests-layout`       | warning  | yes     | test files outside `tests/` (in `test/`, `__tests__/` or `src/`); fix moves them, mirroring `src/`, and rewrites relative TS imports |
| `tests`, `readme`    | warning  | no      | no `tests/`, no `README.md`                                       |
| `slow-script`        | warning  | no      | `*.slow.test.ts` under `tests/` and no `test:slow` script: they never run (test-tiers skill) |
| `e2e-script`         | warning  | no      | tests in `e2e/` and no `test:e2e` script: they never run          |
| `docs`               | warning  | no      | no `docs/` (mirrors `src/`, the spec the tests check)             |
| `dependency-level`   | warning  | no      | a root dependency or source (not a member) that one member uses, or none ([docs/dependencies.md](docs/dependencies.md)) |
| `lock-stale`         | warning  | no      | `uv.lock` or `yarn.lock` out of date with the manifests (checked offline, under a second) |
| `dependency-unused`  | warning  | no      | declared, but nothing in the workspace imports it, runs its bin or names it in a config |
| `dependency-undeclared` | warning | no     | imported, but not declared (tests and configs may lean on the root's dev tooling) |
| `publish`            | warning  | no      | only when `vibes.json` `publish.strategy` is `registry`: a TS workspace outside `apps/` with `"private": true`, no `publishConfig` or no `build` script, or an app without `"private": true` (publish skill, `references/contract.md`; Python members are released by tag) |
| `yarn-github-scope`  | error    | yes     | a repo that takes an `@heygrady` package from the registry without `npmScopes.heygrady` and `npmPreapprovedPackages: ["@heygrady/*"]` in `.yarnrc.yml` (Yarn's age gate would call a fresh version "quarantined"); [rules.md](docs/rules.md) |
| `cross-repo-link`    | warning  | no      | a package linked from another repo; `pkg-doctor pin <name>` once its host publishes ([docs/links.md](docs/links.md)) |
| `vibes-config`       | both     | no      | the root `vibes.json`: missing or off its schema (error), a cross-check (warning: an app or model folder, a registry destination with no script), or a `pin` left in `pkg-doctor.json` (error) ([docs/vibes-config.md](docs/vibes-config.md)) |
| `vibes-home`         | error    | no      | `vibes.json` copies a key with a natural home (package.json, pyproject, tsconfig, Slurm...); a `docs` pointer that resolves to nothing is a warning |

A workspace is TS or Python: `package.json` or `pyproject.toml`. A `deno.json` beside a
`package.json` is that package's Deno exception (it needs WebGPU or another web API Node lacks;
its `test` script runs `deno test`). A `deno.json` alone is a legacy Deno member: it is still
read and checked (tests, README, docs; `*_test.ts` beside the code, which `fix` leaves), and
`deno-only` warns it to migrate. Once it gains a `package.json`, its `*_test.ts` still count in
`tests-layout` (and `fix` still leaves them). No root `deno.json` is expected.

**Legacy repos:** `pkg-doctor.json` takes `off` entries (rule, `paths` or `kind`, `reason`,
`ticket`; `fix` leaves a rule that is off alone) and a baseline that only shrinks
(`pkg-doctor.baseline.json`), the same shape as code-rules ([docs/loose-mode.md](docs/loose-mode.md)).
Without either it is strict mode.

Ownership-map rows and import boundaries are code-rules' job. New names copy the prefix the
repo's other workspaces put before their folder name; a new Python package copies a sibling's
build backend and the root's `requires-python`.

`new` generates its skeleton in code rather than copying template folders: copying a real
workspace would mean renaming identifiers inside arbitrary code, and a skeleton named like its
siblings is all a new package needs. Whole new repos start from text-geometry instead
(`new-repo`, [docs/new-repo.md](docs/new-repo.md); the `repo-create` skill), whose example
workspaces show a filled-in package of each kind.

## Layout

- `src/check.ts`, `src/rules/`: one file per family of rules (`manifest`, `registration`,
  `python`, `node`, `deno`); `src/loose.ts`: `off` and the baseline, on code-rules' primitives.
- `src/storage/`: `pkg-doctor storage` (`asset.ts` the record, `table.ts` the tracked table, `check.ts` the walk and the findings).
- `src/gh/`: `pkg-doctor gh` (`runner.ts` the one injectable door to `gh`; one module per family of rows).
- `src/fix.ts`, `src/register.ts`: the fixes; `src/create.ts`, `src/names.ts`: `new`, with one
  module per kind in `src/templates/` (`ts`, `py`, `ts-cli`, `py-cli`; `context.ts` shared).
- `src/repo/`: `new-repo` (`create.ts` runs it; `copy`, `prune`, `rename`, `reset`; the
  template's examples in `examples.ts`).
- `src/cli.ts` and `src/commands/`: the command line (gunshi; [docs/run.md](docs/run.md)).
- `src/toml.ts`: just enough TOML; `src/workspaces.ts`: finding workspace folders.
