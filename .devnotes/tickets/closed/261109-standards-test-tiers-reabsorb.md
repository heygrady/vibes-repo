---
title: "Fold test-tiers into test-doctor; the root fan-out stays in toolchain"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** mixed domain, but the first framing over-split it. Testing is one domain: what a test is, where it runs (fast, slow, e2e) and how it is declared. Intent kept ([261109-standards-layer-model](../closed/261109-standards-layer-model.md)): no skill that is a topic cut across layers. Scattering tiers across toolchain, work-loop and test-doctor trades one coherent topic for three homes.

Better: fold test-tiers into test-doctor (tier names, the stated need for a slow test, declaring `test:slow`/`test:e2e`, keeping fast tests fast, the gates), and leave only the root fan-out table and the colon trap in toolchain `references/commands.md`, where they already live. Keep at most a stub at test-tiers. Wait for the 2026-11-09 slow-tier rewrite to settle first, and read the open reports naming test-tiers.

## Done when

- [x] Every rule in test-tiers has one home (test-doctor, or toolchain for the root fan-out); links repointed.
- [x] test-tiers is a stub or gone, `skills/README.md` updated, customers told in the log (pointer, not work in their trees).

## Log

- 2026-11-09: filed from the layer-model decision.
- 2026-11-09: reworked per the rubric review: reframed as one testing domain (test-tiers into test-doctor), not scattered across three skills.
- 2026-11-09: framing checked against the rubric (Opus): it holds. Testing is one domain; the repo layer's slot (the root script names, the fan-out, the colon trap) was already in toolchain `references/commands.md`, and the work-loop finish already only names the gates, so nothing scatters. Done: test-doctor gains a Tiers section (the tier table, the fan-out pointer, slow is a smell in brief, the gates and the delegate brief) and `references/tiers.md` with test-tiers' text moved whole (slow is a smell, Not a test, CI fit, absent data, declaring slow tests, E2E, running a gate, the hooks' budget); the test-tiers folder and vibes-repo's `.agents/skills/test-tiers` link are gone (`pkg-doctor skills` removed it). Links repointed in skills, packages (code-rules, git-hooks and pkg-doctor messages and docs), the root `vite.config.ts` and `pyproject.toml`, the catalog and the agents-doctor template. `pkg-doctor skills` drops a link to a skill the package no longer has (tested), once a customer has the package; a customer still linking the checkout has a dangling link until it adopts.
- 2026-11-09: Closed (completed).
