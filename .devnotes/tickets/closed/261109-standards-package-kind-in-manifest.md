---
title: "Record the package kind in the manifest"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From [261109-standards-layer-model](../closed/261109-standards-layer-model.md): the kind is lost after `pkg-doctor new`, so kind rules guess (code-rules `main-guard`
reads `bin` or `[project.scripts]`). Record it: `package.json` `"vibes": { "kind": "ts-cli" }`,
pyproject `[tool.vibes] kind = "py-cli"`. `new` writes it; a rule warns when it is missing;
`fix` infers it for existing workspaces.

## Done when

- [x] `new` writes the kind for every template; tests cover each.
- [x] A missing or unknown kind is a pkg-doctor warning, and `fix` fills it in where it can be inferred.
- [x] Kind rules (`main-guard` first) key on the recorded kind.

## Log

- 2026-11-09: filed from the layer-model decision.
- 2026-11-09: first kind in use. `skills` (vibes-repo's `skills/package.json`) is read by repo-doctor (`WorkspaceDir.kind`), and pkg-doctor keys `checkSkills` and the publish build check on it. `new`, the missing-kind warning and `fix` inference are still to do.
- 2026-11-09 (Opus): done. **Registry:** pkg-doctor `src/kinds/registry.ts`, one shape per kind
  `{ manifest, describe, make?, evidence?, fallback? }`; base kinds `ts`, `py`, `ts-cli`,
  `py-cli`, `py-model-package`, `ts-app`, `py-app`, `skills`. `knownKinds(root)` is the one
  lookup (`new`, `new --list`, `check`, `fix`), and the brand extension point merges a declared
  brand's registry there. `new` stamps the kind into whatever manifest the template writes, so a
  brand's template need not. **Reader/writer:** repo-doctor `src/kind.ts` (`readKind`,
  `withKind`); `WorkspaceDir.kind` reads both manifests. code-rules reads it itself
  (`Workspace.packageKind`), since it depends on nothing. **Rule:** `kind`, package layer
  (a package fact), warning: missing (fixable when the evidence names exactly one), unknown (a
  warning, so brands add kinds without undoing an error), or in the other language's manifest.
  Skipped for dual-manifest, manifest-less and Deno-only folders (their own rule comes first).
  **Inference:** strong evidence (`bin` → ts-cli, `[project.scripts]` → py-cli,
  `src/<module>/features/registry.py` → py-model-package) beats fallback (the folder:
  `packages/` → ts/py, `apps/` → ts-app/py-app); exactly one at the strongest level wins, else
  warn only. **main-guard:** a `*-cli` kind whose manifest names no entry warns (key `entry`);
  every declared entry is still checked whatever the kind (a model package with a CLI imports
  as unsafely). vibes-repo's 8 workspaces recorded by `fix --rule kind`. Read-only runs:
  football-scans 13 of 15 inferred (block-type-model is py-cli and py-model-package;
  tools/rented-gpu has no evidence); tecmo 51 of 100 inferred (48 TS tools/ with no `bin`, the
  legacy Deno `main.ts` layout, and tools/embedding-gemma2-runtime: no evidence; 3 dual-manifest
  packages skipped). Follow-up: text-geometry's example workspaces have no kind yet (its next
  template pass). Closed (completed).
