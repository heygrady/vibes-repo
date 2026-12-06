# Dependency rules (`src/deps/`; the repo-level ones in repo-doctor's `src/deps/`)

The lint for the toolchain skill's dependency policy (`references/dependencies.md`: packages
own their deps and sources, the root holds tooling and members, locks are never stale). Every
rule is a **warning**: it shows what is off and never fails `yarn check`.

| Rule | Module | Finds |
| --- | --- | --- |
| `dependency-level` | repo-doctor `level.ts` | uv: a root `[project].dependencies` entry that is not a member, or a root `[tool.uv.sources]` entry that is not `{ workspace = true }`, declared by one member or none; a source for a package in the root's own `[dependency-groups]` is root tooling (`vibes-test-impacted`) and passes. Yarn: a root `dependencies` entry (not the devDependencies, which hold the tooling) declared or imported by one workspace or none. Two or more users: a root source is the shared line, and passes. |
| `lock-stale` | repo-doctor `locks.ts` | `uv lock --check --offline` fails, or `yarn install --immutable --mode=skip-build` with `YARN_ENABLE_NETWORK=0` fails. Runs only where the lock exists, and only when the whole repo (or `.`) is checked; a tool that is not installed is skipped. About 0.4 s together. When a stale uv lock sits beside a linked path source whose dependencies the lock does not record, the message starts "lock stale: linked package X changed" (the cause is outside this repo). |
| `dependency-undeclared` | `orphans.ts` | an import the workspace does not declare |
| `dependency-unused` | `orphans.ts` | a declaration nothing in the workspace uses |

## Orphans

- **What counts as an import.** TS (`ts-imports.ts`): `import`/`export ... from` and side-effect
  `import "x"` at the start of a line (so code quoted in a one-line string is not read),
  `import("x")`, `require("x")`, `/// <reference types>`; relative, `node:`, builtin and
  protocol specifiers are skipped. Python (`py-imports.ts`): `import a.b, c` and `from a import`
  lines, with triple-quoted strings (docstrings, scripts quoted for another interpreter)
  removed first; the standard library (`py-stdlib.ts`, 3.12 and 3.13) and the member's own
  modules (`src/<module>`, its top-level scripts and folders, and modules beside the importing
  file, such as a tests helper) are skipped.
- **Import names to distributions** (`py-dists.ts`): the root `.venv`'s `*.dist-info`
  (`top_level.txt`, else the `RECORD`, and an editable install's `.pth` folder), then a short
  table of well-known differences (`PIL` is pillow, `yaml` is pyyaml) when nothing is installed,
  then the name itself. Each uv member's `src/<module>` maps to the member.
- **Runtime and dev context.** Files under `src/` are the package's contract: what they import is
  declared by the workspace. Tests, e2e, configs and scripts may also lean on the root's dev
  tooling: the root `package.json` dependencies (Vite+) for TS, the root dev group (pytest) for
  Python.
- **Used**, for a TS declaration: imported, its bin (from `node_modules/<pkg>/package.json`) or
  its name appears in the workspace's scripts, a config in its folder names it (`tsconfig*.json`,
  `*.config.*`, `deno.json`), or it is `@types/<x>` for an imported `<x>` (`@types/node` for
  builtins). For Python: an import maps to it. Declarations are `dependencies`,
  `devDependencies`, `peerDependencies` and `optionalDependencies`; for uv,
  `[project].dependencies`, its extras and its `[dependency-groups]`.

## Exceptions (`pkg-doctor.json`)

Orphans have false positives, so each repo lists its calibrated ones, with the reason, in its
`pkg-doctor.json` (pkg-doctor's own config, beside the loose-mode `off` entries; not
`vibes.json`, which holds no config with a natural home):

```json
{
  "dependencies": {
    "exceptions": [
      { "package": "@types/*", "rule": "dependency-unused", "reason": "type-only: the compiler loads it" },
      { "package": "torch", "rule": "dependency-undeclared", "paths": ["tools/rented-gpu"], "reason": "jobs run in the GPU image, which installs it" }
    ]
  }
}
```

- `package`: the npm name or the normalized distribution name as the finding prints it; `*`
  matches any run (`pytest-*`). `rule`: one of the three above. `paths` (optional): the
  workspace folders, `*` allowed, `.` for the root (for `dependency-level`); none means every
  workspace. `reason`: required.
- An entry off this shape is a `config` error on `pkg-doctor.json`.
- The template (vibes-repo-example) ships the common false positives pre-listed: type-only packages,
  CLI-only tools, plugins a config or an entry point loads. `repo-doctor new-repo` copies them.
- A whole rule can still be turned off for some folders with an `off` entry (loose mode), and
  `baseline --init` records these warnings like any other.

The exceptions (`exceptions.ts`), declared names (`declared.ts`) and the TS import scan
(`ts-imports.ts`, `files.ts`) are repo-doctor's too, since both layers read them.

Tests: `tests/deps/` here for the orphans; repo-doctor's `tests/deps/` for the level, the
exceptions and the lock checks (temp repos; a fake runner, and once with real uv).
