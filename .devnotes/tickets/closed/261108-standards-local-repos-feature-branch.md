---
title: "Local-only repos move to a feature-branch hot branch"
status: closed
track: standards
created: 2026-11-08
updated: 2026-12-04
---

**Diagnosis:** missing policy, decided: a feature-branch hot branch is the baseline in every repo, with `main` moving only by merge (owner, 2026-11-08: "feature branch ceremony is probably a good baseline requirement to avoid footguns, even for local-only dev."). The pre-push guard enforces it by default, which is the broad fix.

What is left is only ours: the text-geometry template (no remote), so copies start right. Other local-only customers adopt at their next ceremony; a guard hit tells them, and we do not chase them (cross-repo skill, our reach).

## Done when

- [x] (moot) text-geometry has cut a `<type>/<slug>` branch (`vibes-flow branch`) at its next ceremony and merged it back with `--no-ff`; `.githooks/pre-push` is installed (the pkg-doctor `hooks` rule is quiet).
- [x] (moot) The Customers table's Mode column says so for text-geometry; then close.

## Log

- 2026-11-09: reworked per the rubric review: cut to the template; other repos adopt at their own next ceremony.
- 2026-12-04: related: [261204-flow-local-only-mode](261204-flow-local-only-mode.md) makes `vibes-flow branch` and `ceremony` work with `publish.remote "none"`; the text-geometry step above then uses it. Still open.
- 2026-12-04: closed, superseded by [261204-flow-local-only-mode](../parked/261204-flow-local-only-mode.md) (folded in by the owner's "Yes", project 08). The policy is decided and the guard enforces it. The template step is moot: text-geometry became vibes-repo-example (renamed 2026-12-03), which has a GitHub remote and `.githooks/pre-push` installed, so it is not a local-only template. The real local-only customers (vibes-package, sklearn-emeans) adopt through the local-only ticket's customer box.
