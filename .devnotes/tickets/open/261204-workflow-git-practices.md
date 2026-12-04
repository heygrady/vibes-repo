---
title: "Git practices: local-first release branches, GitHub release automation, conventional commits, automated changesets"
status: open
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Review of how vibes-repo, vibes-model and vibes-package use git, against the owner's four goals,
with a four-phase plan. Owner's words, goals and phases:
[projects/08-git-practices](../../projects/08-git-practices/README.md).

## Done when

- [ ] The plan's phases land or are dropped by the owner (phase 1 quick fixes, phase 2 local-only
      mode and changesets, phase 3 GitHub CI release automation, phase 4 cross-CLI worker commits).

## Log

- 2026-12-04: filed from the inventory and plan reports on branch `docs/git-practices`.
- 2026-12-04: Owner to decide: plan items 5 (drop per-commit changeset commits), 7 (required CI
  checks via a GitHub App token) and 10 (scoped relay commits versus driver-owned).
- 2026-12-04: Item 5 decided yes (owner), widened to dropping the changesets compatibility layer:
  [261204-publish-history-only-versioning](261204-publish-history-only-versioning.md) (replaces
  item 1's `treeKey` exclusion). Follow-up:
  [261204-publish-language-adapters](261204-publish-language-adapters.md) (node, uv, then Cargo).
  To integrate into the plan and the project README.
