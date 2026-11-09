---
title: "Brand extension point and vibes.json "brands""
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From [261109-standards-layer-model](../closed/261109-standards-layer-model.md) (Brand extension point section): a brand is a TS package in its own repo exporting
`kinds` (the `TEMPLATES`/`MAKERS` shape), `rules` keyed by kind, `release` steps per environment
(or an explicit no-op), and the names of its skills. A repo declares its brands in a new
`vibes.json` key, `"brands"`. pkg-doctor `new --list`/`check` and publish `release` load them;
the base kinds use the same interface. Needs
[261109-standards-package-kind-in-manifest](../closed/261109-standards-package-kind-in-manifest.md) (done: brands merge into pkg-doctor `knownKinds(root)`, one `KindSpec` per kind).

## Done when

- [ ] `"brands"` is in the vibes-config schema and the Python twin, documented in toolchain `references/vibes-config.md`.
- [ ] pkg-doctor and publish load declared brands; the base kinds are registered through the same interface.
- [ ] py-model-package moves to vibes-model as the first brand; vibes-package's optional rules plug in as the second.
- [ ] Then: does vibes-package stand on its own? Owner call; re-absorb if not.

## Log

- 2026-11-09: filed from the layer-model decision.
