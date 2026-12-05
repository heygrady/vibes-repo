---
title: "Demux code-organization: repo half stays, package half joins split-file"
status: open
track: standards
created: 2026-11-09
updated: 2026-12-04
---

From [261109-standards-layer-model](../closed/261109-standards-layer-model.md): code-organization is a mixed domain. The repo half (domains owned by workspaces,
apps/packages/tools, dependency direction, ownership map, cross-workspace imports, new package or
new repo) stays. The package half (entry files, `features/`, folders, file size, internal imports)
joins split-file and reconciles with vibes-package `docs/domains.md`, where it is duplicated. code-rules stays
one tool; its rules are tagged by layer.

## Done when

- [ ] Each rule in code-organization has one home, the duplicate with vibes-package `docs/domains.md` is gone.
- [ ] code-rules rules carry a layer tag; links to the moved sections are repointed.

## Log

- 2026-11-09: filed from the layer-model decision.
- 2026-12-04: triage 2, size M, not started. `skills/code-organization/references/` is unchanged (`domains-to-repos`, `enforcement`, `hidden-and-shadow-domains`) and code-rules has no layer tags. Next step: diff the package half of code-organization (entry files, `features/`, folders, file size, internal imports) against vibes-package `docs/domains.md` (its section "Against today's code-organization skill" is the starting list), keep one home per rule, then tag the code-rules rules by layer as pkg-doctor's `layers.ts` does.
