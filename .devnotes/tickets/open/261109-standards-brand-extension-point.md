---
title: "Brand extension point and vibes.json "brands""
status: open
track: standards
created: 2026-11-09
updated: 2026-12-04
---

From [261109-standards-layer-model](../closed/261109-standards-layer-model.md) (Brand extension point section): a brand is a TS package in its own repo exporting
`kinds` (the `TEMPLATES`/`MAKERS` shape), `rules` keyed by kind, `release` steps per environment
(or an explicit no-op), and the names of its skills. A repo declares its brands in a new
`vibes.json` key, `"brands"`. pkg-doctor `new --list`/`check` and publish `release` load them;
the base kinds use the same interface. Needs
[261109-standards-package-kind-in-manifest](../closed/261109-standards-package-kind-in-manifest.md) (done: brands merge into pkg-doctor `knownKinds(root)`, one `KindSpec` per kind).

## Done when

- [x] `"brands"` is in the vibes-config schema and the Python twin, documented in toolchain `references/vibes-config.md`.
- [x] pkg-doctor and publish load declared brands; the base kinds are registered through the same interface.
- [ ] py-model-package moves to vibes-model as the first brand; vibes-package's optional rules plug in as the second.
- [ ] Then: does vibes-package stand on its own? Owner call; re-absorb if not.
- [ ] A brand declares a real release step (vibes-model's HF upload, box 3 step 1), run by the ceremony's release step. Moved from [261109-flow-ceremony-automation](../closed/261109-flow-ceremony-automation.md) #8 (2026-12-04); the mechanism (`brand-release.ts`) is done.
- [ ] vibes-model gets a pointer ticket for the py-model-package template and an hf skill (Hugging Face CLI: auth, private repos, upload and download of models and datasets); the brand's `skills` then lists `hf`. Merged from [261109-standards-py-model-package-to-vibes-model](../closed/261109-standards-py-model-package-to-vibes-model.md) (owner, 2026-11-09: py-model-package "your call. vibes-model makes sense"; hf: "we should own hf, possibly we want that to live in vibes-model").
- [ ] archive-upkeep's `hf` CLI wording links the vibes-model skill once it exists (same source).
- [ ] vibes-package's own migration tickets (`~/projects/vibes-package/.devnotes/tickets/open/261108-migration-order.md`) are revised to the layer-model decision (core package rules stay here; only optional rules and the skills half move), theirs to do; and `skills/README.md` and `docs/adopting.md` describe the three standards repos. Merged from [261108-standards-package-policy-handover](../closed/261108-standards-package-policy-handover.md), the umbrella over [repo-doctor-split](../closed/261108-standards-repo-doctor-split.md), this ticket, [code-organization demux](261109-standards-code-organization-demux.md) and [test-tiers re-absorb](../closed/261109-standards-test-tiers-reabsorb.md); close this ticket's side when those are done or closed.

## Box 3 plan (cross-repo; for a handoff)

The interface is in place (pkg-doctor `docs/brands.md`). py-model-package is still a base kind
here. Each repo gets its own ticket, commit pass and log line (`cross-repo` skill); the owner repo
of each step holds the work, vibes-repo holds only this ticket and the drop.

1. **vibes-model: the first brand.** A new TS workspace `packages/brand`, published as
   `@heygrady/vibes-model-brand` (the repo's first TS package: `pkg-doctor new ts`, registry
   publish per the cross-repo skill). Its default export: `brandApi: 1`, `name: "vibes-model"`,
   `kinds: { "py-model-package": ... }` moved from pkg-doctor `src/templates/py-model-package.ts`
   and its `BASE_KINDS` entry (template, evidence; `rigCorePath` becomes the brand's own, relative
   to rig-core in its repo), `skills: ["model-package"]` (plus the `hf` skill of
   261109-standards-py-model-package-to-vibes-model when it exists), and a `release` that is an
   explicit no-op everywhere until the HF upload is a step (then: `github` stage). Rules keyed to
   the kind (a registry module, `features/contract`) come from the model-package skill's checklist.
   Tests copy pkg-doctor's `tests/brand-fixture` pattern.
2. **vibes-repo: drop the base kind**, after vibes-model publishes it: remove `py-model-package`
   from `BASE_KINDS`, its template and test, `rigCorePath` from `TemplateContext`; package-create
   says a model package comes from the vibes-model brand. A repo with a recorded
   `py-model-package` and no brand then gets the `kind` warning naming its declared brands, which
   is the pointer. Behavior change line in the log; pointer tickets in customers with model
   packages (text-geometry, football-scans: check `pyproject` `[tool.vibes] kind`) to add
   `"brands": ["@heygrady/vibes-model-brand"]` and pin it.
3. **vibes-package: the second brand**, for its optional package opt-ins (layer-model Decision):
   `@heygrady/vibes-package-brand` with no kinds and `rules` keyed to the base kinds (`ts`, `py`,
   `ts-cli`, `py-cli`), each the mechanical half of a vibes-package doc (domains.md's feature
   layout, say), `skills: ["vibes-package", "domain-doctor"]`. Its repo declares itself as a
   brand to dog-food it.
4. **Then box 4**: with both brands live, the owner's call on whether vibes-package stands alone.

## Log

- 2026-11-09: filed from the layer-model decision.
- 2026-11-09: boxes 1-2 (feat/brand-extension-point). `"brands"` in the vibes-config schema,
  `VibesConfig.brands`, the Python twin's `declared_brands`, toolchain `references/vibes-config.md`.
  The interface lives in repo-doctor `src/brands/` (`Brand<K>`, `BRAND_API = 1`, `loadBrands`):
  pkg-doctor and publish both load brands and both build on repo-doctor, and the missing-brand
  finding is the repo layer's; the kind shape stays pkg-doctor's (`PackageBrand =
  Brand<KindSpec>`). Base kinds are `BUILTIN_BRAND` ("base"); `knownKinds(root)` merges declared
  brands (later wins). New repo rule `brand` (error: missing, broken, invalid, api; plus `kind
  <brand>/<kind>` for a bad kind): a declared brand is relied on, so a silent skip is wrong.
  Brand rules run as `<brand>/<rule>`, layer `brand`, `off`/baseline-able. publish `release`
  refuses when a brand did not load and ends each running stage with the brands' steps (run or
  no-op). Contract: pkg-doctor `docs/brands.md`. Fixture brand `tests/brand-fixture`. Box-3
  plan above; stays open for it.
- 2026-12-04: took #8 (domain ceremony steps through the brand hook) from 261109-flow-ceremony-automation; see the box above.
- 2026-12-04: folded in two tickets (backlog close-out, [triage report](../../reports/261204-backlog-triage.md)). [261109-standards-py-model-package-to-vibes-model](../closed/261109-standards-py-model-package-to-vibes-model.md): its box 2 (pkg-doctor drops the `py-model-package` kind) is step 2 of Box 3 above; its pointer-ticket and archive-upkeep boxes are carried above. [261108-standards-package-policy-handover](../closed/261108-standards-package-policy-handover.md) (a mixed-domain umbrella settled by the layer model, owner 2026-11-09: "Repo defines the workspace management contract and the core thing a workspace repo manages is packages."): its three boxes are carried above.
- 2026-12-04: triage 2, size M, all boxes are other repos' work. The mechanism is done here (boxes 1-2 and `brand-release.ts`). Neither vibes-model nor vibes-package declares `"brands"` in `vibes.json` yet; vibes-model has the pointer `261109-skills-hf-and-py-model-package-from-vibes-repo` (open) and no `hf` skill. Next step: a vibes-model session builds `@heygrady/vibes-model-brand` (the py-model-package kind and its HF release step), pins it, and drops the kind from pkg-doctor; vibes-package follows as the second brand. Nothing more to do in vibes-repo until then.
