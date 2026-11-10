# Brands: the brand-author contract

A **brand** is a TS package in its own repo that extends the package layer for the repos that
declare it: package kinds `new` can make and `check` knows, rules keyed by kind, release steps per
environment, and the names of its skills. The base kinds (`ts`, `py`, `ts-cli`, `py-cli`...) are
registered through the same interface, as the built-in brand `base` (`src/kinds/brands.ts`). The
decision: `.devnotes/tickets/closed/261109-standards-layer-model.md`, Brand extension point.

## Declaring brands (the repo)

```json
{ "brands": ["@heygrady/vibes-model-brand"] }
```

`vibes.json` `"brands"` lists package names (toolchain skill, `references/vibes-config.md`). Each
is resolved as an installed package from the repo root (`createRequire` at the root's
`package.json`), so a brand is pinned or linked like any tool: a root devDependency, `repo-doctor
pin` for the published version, `yarn link` while you work on it. Order matters only when two
brands add a kind with the same name: the later one wins, and any brand wins over a base kind.

## The interface (`brandApi` 1)

The brand package's entry has one default export. Types: `PackageBrand` from
`@heygrady/pkg-doctor` (a type-only devDependency; the shape is plain data and functions, so the
brand needs none of our tools at runtime). The envelope and its loader are repo-doctor's
(`src/brands/`), because pkg-doctor and publish both load brands and both build on it; what a
kind is (`KindSpec`) stays pkg-doctor's.

```ts
import type { PackageBrand } from "@heygrady/pkg-doctor";

export default {
  brandApi: 1, // the API it was built for
  name: "vibes-model", // short, lowercase, "-" joined; rule ids are <name>/<rule>; not "base"
  kinds: {
    "py-model-package": {
      manifest: "pyproject.toml", // or "package.json": where the kind is recorded
      describe: "uv model package: ...", // the new --list line
      make: (ctx) => [{ path: `${ctx.dir}/pyproject.toml`, text: "..." }], // optional
      evidence: (e) => e.has(`src/${e.module}/features/registry.py`), // optional, for fix
      fallback: false, // optional: weak evidence counts only when no strong kind matches
    },
  },
  rules: [
    {
      id: "registry-current",
      kinds: ["py-model-package"], // any kinds, base ones included
      check: (w) => (w.has(`src/x/features/registry.py`) ? [] : [{ severity: "error", message: "..." }]),
    },
  ],
  release: (pkg, stage) =>
    stage === "github"
      ? { name: "hf", run: (p) => `pushed ${p.tag} to the hub` }
      : { name: "hf", noOp: `the hub release runs in the github stage` },
  skills: ["model-package"],
} satisfies PackageBrand;
```

- **`kinds`**: the `KindSpec` shape of `src/kinds/registry.ts`. `make(ctx)` gets the
  `TemplateContext` (`dir`, `leaf`, `name`, `module`, `description`, the siblings' build system,
  `requiresPython`...) and returns the files; `new` records the kind in the manifest after it. A
  kind without `make` is recorded and checked but not made. A kind declared badly (an unknown
  `manifest`, no `describe`) is left out with a `brand` error.
- **`rules`**: each runs on every workspace whose recorded kind is in `kinds`. `check(w)` gets
  `{ root, dir, kind, name, read(path), has(path) }` (paths inside the workspace) and returns
  `{ severity, message, key? }` findings. They are reported as `<brand>/<rule>`, in layer `brand`,
  never fixable; `pkg-doctor.json` `off` entries and the baseline take them like any rule. A
  rule that throws is an error finding of that rule.
- **`release(pkg, stage)`**: asked in each publish stage that runs (`local`, `github`,
  `web-host`), once per versioned package of one of the brand's own kinds. `pkg` is `{ root,
  dir, folder, name, kind, version, tag }`. Return a step `{ name, run(pkg) }` (`run` returns a
  short detail, or throws to stop the release) or an explicit no-op `{ name, noOp: reason }`.
  Publish prints each as `  <brand>/<name> <folder>: run (...)` or `: no-op: <reason>`, at the
  end of its stage. A stage that is a no-op as a whole does not ask.
- **`skills`**: the skills the brand ships, linked the usual way (`pkg-doctor skills`). The
  built-in brand's are package-create, package-doctor and cli-feature.

## Loading and failure

| Case | What happens |
| ---- | ------------ |
| Declared, not installed | `brand` error (`missing <pkg>`) in `check`; `release` refuses before anything runs |
| Throws while loading | `brand` error (`broken <pkg>`), with the message |
| No default export with a `brandApi` number, bad `name`, `rules` not a list, `release` not a function, a name another brand took | `brand` error (`invalid <pkg>`) |
| `brandApi` newer than these tools speak | `brand` error (`api <pkg>`): update the tools (`repo-doctor pin --latest`) or pin an older brand |
| A kind declared badly | `brand` error (`kind <brand>/<kind>`); the brand's other kinds load |
| A workspace records a kind no brand supplies | `kind` warning naming the declared brands |

Why errors: a declared brand is relied on. Skipping one quietly would pass a check that never ran
its rules, or finish a release that never ran its steps: the silent skip the explicit no-op rule
forbids. An unknown kind stays a warning, since declaring the brand that supplies it is the fix.

## Building one

- **Plain JS at runtime.** Node does not strip types under `node_modules`, so the published entry
  is built JS (`publishConfig.exports`, `vp pack`, like our tools); a linked checkout may point at
  `src/index.ts`, since its real path is outside `node_modules`. Loading is synchronous
  (`require` of an ES module), so no top-level `await`.
- **Versioning the API.** `BRAND_API` (repo-doctor `src/brands/api.ts`) moves only for a change an
  older brand would misread; a brand states the one it was built for, and a newer one is refused.
- **Testing.** pkg-doctor's own fixture is `tests/brand-fixture/` (one kind, one rule, one release
  step), linked into a throwaway repo's `node_modules`: copy that pattern.
