# Rules (`src/rules/`)

The table in the [README](../README.md) lists every rule. Two need the reasoning:

- **`python-build`** (error): a uv member with no `[build-system]` and no
  `[tool.uv] package = false` is built with setuptools as soon as the root depends on it, which
  breaks `uv sync`. Give it a backend, or mark it virtual.
- **`python-virtual`** (warning): a virtual member is registered and synced but not importable by
  name. Fine for a folder of scripts; a package gets `src/` and a backend
  ([migrations](../../../skills/package-doctor/references/migrations.md)).

- **Deno members** (`deno.json` alone, `src/rules/deno.ts`): registered by the root `deno.json`
  `workspace` globs (`deno-workspace`), public through `exports` (`deno-exports` warns when there
  is none; apps are exempt), with tests, README and docs like any workspace. Deno names tests
  `*_test.ts` beside the code; `tests-layout` reports them but is not fixable here (moving them
  is a repo's own decision; a repo keeping the convention turns the rule off for `kind: "deno"`).
  A `deno.json` with a `pyproject.toml` is a dual-language folder: a `manifest` error.

Errors fail `yarn check`; warnings show what is left and never block. A fixable finding names
`pkg-doctor fix`, which changes manifests and moves stray tests, and nothing else.
