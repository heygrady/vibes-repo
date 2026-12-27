---
name: package-create
description: Start a new workspace package on policy in a Yarn + uv hybrid monorepo - decide that it deserves a package, pick packages/ tools/ or apps/ and the language, create it with pkg-doctor new (named, built and registered like its siblings), add its ownership-map row, and move the first code in. Use when a new domain appears, when the user says "make a package for X", or when split-file decides a responsibility is its own package.
---

# Create a package

## Does it deserve one?

A package is a domain with its own words, data or dependencies that other code uses through a
small surface (`code-organization`; `split-file` has the feature vs package test). When it
is a sub-domain of an existing package, it is a **feature**, born in `features/` there, not a
new workspace. A new package is a separate domain, or a **promotion**: a feature a second
package now needs. Moving a feature out is a package-create plus a move of its callers in the
same commit and a new edge in the ownership map.

## The happy path

1. **Where.** `packages/` for a library other workspaces import; `tools/` for repo tooling and job
   runners (never imported by packages or apps); `apps/` for something that runs and composes
   domains. Language: whichever the code will be in.
2. **Create it.** From the repo root:
   `yarn pkg-doctor new py packages/<name> -d "what it owns"` (or `ts`). It copies the repo's
   naming prefix, build backend and `requires-python` from the existing workspaces, writes the
   manifest, `src/` entry, a first test and a README, and registers a Python package with uv.
   The manifest records the kind (`"vibes": { "kind": "ts" }` in `package.json`, `[tool.vibes]
   kind = "py"` in pyproject), so rules key on it later; leave it in.
   Add `--dry-run` to see the files first; `new --list` shows the kinds: the base kinds plus
   those of each brand `vibes.json` declares (`"brands"`: a package from another repo that adds
   kinds, rules and release steps; vibes-repo pkg-doctor `docs/brands.md`). A command-line tool is
   `ts-cli` or `py-cli`: the `cli-feature` skill has its shape and contract. A trained or rule model
   is `py-model-package` (a stable interface, `features/`, a registry, on `example-models`'
   rig-core; the `model-package` skill there). A data store is `py-store` (the `vibes-store` skill). A brand's kind comes with its brand's skill.
3. **Install.** `uv sync --inexact` (Python) or `yarn` (TS). Plain `uv sync` is exact: it removes
   every installed package the lock does not name, in an environment other agents and live jobs
   share (toolchain skill, the exact-sync warning). Exact sync is for a fresh clone.
4. **Ownership map.** Add the row: what it owns (the README's first line), what it may depend on.
5. **Move the first code in**, replacing the placeholder module, test and docstring, and the
   README's **What's here**: one line per export or command other code may use, so an agent
   looks there before reimplementing one (a usage block or a table of rules does the same job).
   Declare the
   workspaces it imports as dependencies: TS as `"workspace:*"` (also between packages shared by
   `yarn link`; the customer links them together, see toolchain, Sharing across repos), Python as
   `dependencies = ["block-store"]` plus `[tool.uv.sources] block-store = { workspace = true }`.
6. **Green.** `yarn check` (pkg-doctor and code-rules included) and `yarn test`.

## Good to know

- The tool is a start, not a template engine: the README, tests and entry file are for you to make
  real. A package that stays a placeholder is worse than no package.
- The repo has no `pkg-doctor`? Link it from vibes-repo (`yarn link --private
  ~/projects/vibes-repo/packages/pkg-doctor`, a `"*"` devDependency, `"check:packages":
  "pkg-doctor"` in `check`), or follow the steps by hand with the `toolchain` skill.

## Diagnostics

If the repo's `AGENTS.md` says `Diagnostics: on`, end with the diagnostic turn
([work-loop/references/diagnostics.md](../work-loop/references/diagnostics.md)).
