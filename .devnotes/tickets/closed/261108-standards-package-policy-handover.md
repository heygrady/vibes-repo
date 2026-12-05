---
title: Hand package policy and package tools over to vibes-package
status: closed
track: standards
created: 2026-11-08
updated: 2026-12-04
---

**Diagnosis:** mixed domain (pkg-doctor blurs repo and package policy), settled by the layer model ([261109-standards-layer-model](../closed/261109-standards-layer-model.md), owner "approved"). Intent kept (owner, 2026-11-08: "We want vibes-repo to offload responsibility for package policy and tools to vibes-package."), revised by the owner's 2026-11-09 call: "Repo defines the workspace management contract and the core thing a workspace repo manages is packages." So the core package rules stay here; only optional rules and the skills half move.

This ticket is now the umbrella over tickets that carry the work: [261108-standards-repo-doctor-split](../open/261108-standards-repo-doctor-split.md) (the pkg-doctor demux), [brand extension point](../open/261109-standards-brand-extension-point.md) and [package kind in manifest](../closed/261109-standards-package-kind-in-manifest.md) (how optional rules plug in), [code-organization demux](../open/261109-standards-code-organization-demux.md) and [test-tiers re-absorb](261109-standards-test-tiers-reabsorb.md) (the skills half). vibes-package's migration tickets (`~/projects/vibes-package/.devnotes/tickets/open/261108-migration-order.md`) are theirs to revise. Close this one when those are filed (they are) and vibes-package's own tickets carry the plan.

## Done when

- [ ] vibes-package's migration tickets are revised to the decision (a pointer from here, theirs to do).
- [ ] `skills/README.md` and `docs/adopting.md` describe the three standards repos.
- [ ] The tickets named above are done or closed; then close this one.

## Log

- 2026-11-08: filed. Pointer line added to `skills/README.md` and `docs/adopting.md`; nothing moved.
- 2026-11-09: owner, on where pkg-doctor belongs: "It's just as reasonable for the pkg tools to remain core to the repo because our repo is defined necessarily as a yarn+uv hybrid workspace ... Repo defines the workspace management contract and the core thing a workspace repo manages is packages." This pulls against the 2026-11-08 direction for the pkg-doctor half of the plan (the skills half is unaffected). Asked the owner whether to hold the pkg-doctor move; nothing moves meanwhile.
- 2026-11-09: pkg-doctor half on hold pending 261109-standards-layer-model (owner: "no firm decision has been made").
- 2026-11-09: revised to the owner's decision (layer model, "approved"): core package rules stay in vibes-repo; only optional rules move, through the brand extension point; vibes-package's standalone case is revisited after.
- 2026-11-09: reworked per the rubric review: made an explicit umbrella over the demux, brand, kind and skills tickets; the vibes-package side is theirs.
- 2026-12-04: closed (superseded): merged into [261109-standards-brand-extension-point](../open/261109-standards-brand-extension-point.md). Its unfinished boxes and the owner decision are carried there. Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)).
