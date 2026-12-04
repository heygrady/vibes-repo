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

One ticket per box, in burndown order (one branch and PR each):

- [ ] [261204-flow-ceremony-lock](261204-flow-ceremony-lock.md)
- [ ] [261204-flow-git-doc-drift](261204-flow-git-doc-drift.md)
- [ ] [261204-publish-history-only-versioning](261204-publish-history-only-versioning.md)
- [ ] [261204-publish-github-releases](261204-publish-github-releases.md)
- [ ] [261204-workers-commit-plumbing](261204-workers-commit-plumbing.md)
- [ ] [261204-flow-local-only-mode](261204-flow-local-only-mode.md)
- [ ] [261204-publish-language-adapters](261204-publish-language-adapters.md)
- [ ] [261204-gh-app-token-ci-gate](261204-gh-app-token-ci-gate.md)

## Log

- 2026-12-04: filed from the inventory and plan reports on branch `docs/git-practices`.
- 2026-12-04: Owner to decide: plan items 5 (drop per-commit changeset commits), 7 (required CI
  checks via a GitHub App token) and 10 (scoped relay commits versus driver-owned).
- 2026-12-04: Item 5 decided yes (owner), widened to dropping the changesets compatibility layer:
  [261204-publish-history-only-versioning](261204-publish-history-only-versioning.md) (replaces
  item 1's `treeKey` exclusion). Follow-up:
  [261204-publish-language-adapters](261204-publish-language-adapters.md) (node, uv, then Cargo).
  To integrate into the plan and the project README.
- 2026-12-04: burndown filed as seven child tickets (the boxes above); owner decided items 5, 7
  and 10 yes. Order and decisions in the project README.
- 2026-12-04: Filed [261204-flow-ceremony-lock](261204-flow-ceremony-lock.md) at the top of the
  burndown (owner). Burndown started: one ticket at a time, re-assessed after each.
