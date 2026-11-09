---
title: "Demux pkg-doctor in place: repo half to repo-doctor, core package rules stay"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

From [261109-standards-layer-model](261109-standards-layer-model.md) (owner "approved"): pkg-doctor is a mixed domain. Split it in place, in vibes-repo, as
small green repo jobs ([261108-standards-repo-doctor-split](../open/261108-standards-repo-doctor-split.md) has the passes and the map).
The repo half (registration and manifest rules, `vibes.json`, hooks, yarnrc, cross-repo links,
new-repo, gh, baseline) goes to `packages/repo-doctor`. The core package rules (shape, declared
deps, tests-layout, `new` with the base kinds) stay in pkg-doctor. `storage` goes to the ops
skills' tool. Each rule is tagged with its layer.

## Done when

- [ ] Every pkg-doctor rule and command has a layer tag, and the repo half runs from repo-doctor.
- [ ] pkg-doctor holds only core package rules and `new`; storage has its own home.
- [ ] Customers' `check` scripts run both tools; `yarn check` and `yarn test` are green here.

## Log

- 2026-11-09: filed from the layer-model decision.
- 2026-11-09: Closed (superseded by [261108-standards-repo-doctor-split](../open/261108-standards-repo-doctor-split.md)): same work; the layer-tag and customer-check boxes moved there.
