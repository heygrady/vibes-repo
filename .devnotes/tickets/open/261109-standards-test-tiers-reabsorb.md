---
title: "Re-absorb test-tiers into toolchain, work-loop and test-doctor"
status: open
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From [261109-standards-layer-model](261109-standards-layer-model.md): test-tiers is a bad split (by topic, across layers). Tier names, root fan-out and
the gates go into toolchain `references/commands.md` and work-loop; declaring a package's
`test:slow`/`test:e2e`, the stated need and keeping fast tests fast go into test-doctor. Keep at
most a stub pointing at both. Read the open reports naming test-tiers first.

## Done when

- [ ] Every rule in test-tiers has one home in toolchain, work-loop or test-doctor; links repointed.
- [ ] test-tiers is a stub or gone, `skills/README.md` updated, customers told in the log.

## Log

- 2026-11-09: filed from the layer-model decision.
