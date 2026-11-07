# Rules (`src/rules/`)

The table in the [README](../README.md) lists every rule. Two need the reasoning:

- **`python-build`** (error): a uv member with no `[build-system]` and no
  `[tool.uv] package = false` is built with setuptools as soon as the root depends on it, which
  breaks `uv sync`. Give it a backend, or mark it virtual.
- **`python-virtual`** (warning): a virtual member is registered and synced but not importable by
  name. Fine for a folder of scripts; a package gets `src/` and a backend
  ([migrations](../../../skills/package-doctor/references/migrations.md)).

Errors fail `yarn check`; warnings show what is left and never block. A fixable finding names
`pkg-doctor fix`, which changes manifests and moves stray tests, and nothing else.
