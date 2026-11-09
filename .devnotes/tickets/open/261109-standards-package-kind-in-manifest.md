---
title: "Record the package kind in the manifest"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From [261109-standards-layer-model](../closed/261109-standards-layer-model.md): the kind is lost after `pkg-doctor new`, so kind rules guess (code-rules `main-guard`
reads `bin` or `[project.scripts]`). Record it: `package.json` `"vibes": { "kind": "ts-cli" }`,
pyproject `[tool.vibes] kind = "py-cli"`. `new` writes it; a rule warns when it is missing;
`fix` infers it for existing workspaces.

## Done when

- [ ] `new` writes the kind for every template; tests cover each.
- [ ] A missing or unknown kind is a pkg-doctor warning, and `fix` fills it in where it can be inferred.
- [ ] Kind rules (`main-guard` first) key on the recorded kind.

## Log

- 2026-11-09: filed from the layer-model decision.
