# Rules (`src/rules/`; the repo layer's in repo-doctor's `src/rules/`)

The table in the [README](../README.md) lists every rule. Two need the reasoning:

- **`python-build`** (error): a uv member with no `[build-system]` and no
  `[tool.uv] package = false` is built with setuptools as soon as the root depends on it, which
  breaks `uv sync`. Give it a backend, or mark it virtual.
- **`python-virtual`** (warning): a virtual member is registered and synced but not importable by
  name. Fine for a folder of scripts; a package gets `src/` and a backend
  ([migrations](../../../skills/package-doctor/references/migrations.md)).

- **`yarn-github-scope`** (error, fixable): a repo that takes an `@heygrady` package from the
  registry (any range that is not `workspace:`, `portal:`, `link:` or `file:`) needs `.yarnrc.yml`
  to hold `npmScopes.heygrady` (GitHub Packages) and `npmPreapprovedPackages: ["@heygrady/*"]`.
  Without the preapproval Yarn's age gate refuses a fresh version as "quarantined". `pkg-doctor fix`
  writes both (repo-doctor's `src/rules/yarnrc.ts`, `yarnrcMissing` and `fixYarnrc`); nothing is skipped silently.
- **`publish`** (warning): in a repo that publishes to a registry, every TS workspace outside
  `apps/` is a library (`src/rules/publish.ts`): not `"private": true`, a `publishConfig`, a
  `build` script; every app is `"private": true`. `templates/` is not a workspace root, so
  template folders are never looked at; Python members are released by tag and not checked.
- **Deno is a per-package exception** (`src/rules/deno.ts`): a `deno.json` beside a
  `package.json` is that package's Deno config and draws no finding. A legacy Deno member
  (`deno.json` alone) warns `deno-only` (migrate to `package.json`; a warning, so a legacy repo's
  check still passes) and is not registered anywhere: there is no root `deno.json` workspace to
  check against. It gets tests, README and docs like any workspace. Deno names tests
  `*_test.ts` beside the code; `tests-layout` reports them but is not fixable here (moving them
  is a repo's own decision; a repo keeping the convention turns the rule off for `kind: "deno"`).
  They keep counting once the member gains a `package.json` ([tests-layout.md](tests-layout.md)).
  A `deno.json` with a `pyproject.toml` is a dual-language folder: a `manifest` error.

Errors fail `yarn check`; warnings show what is left and never block. A fixable finding names
`pkg-doctor fix`, which changes manifests and moves stray tests, and nothing else. A bare `fix`
applies only what the shown errors need; a fixable warning names `fix --rule <rule>` ([run.md](run.md)).
The dependency rules (`dependency-level`, `dependency-unused`, `dependency-undeclared`,
`lock-stale`): [dependencies.md](dependencies.md).
