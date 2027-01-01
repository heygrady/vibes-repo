---
title: Pointer: migrate neat-js and hexagonoids onto @heygrady/publish (ciMode: auto)
status: closed
track: adoption
created: 2026-12-27
updated: 2026-12-27
---

Pointer ticket tracking the rollout of [project 11](../../projects/11-publish-alignment/README.md)
to `neat-js` and `hexagonoids` once the `vibes-repo` prerequisites land and publish. Each consumer
repo holds its own migration ticket and project:

- `neat-js`: `.devnotes/projects/02-publish-alignment/README.md` and
  `.devnotes/tickets/open/261227-repo-adopt-vibes-publish.md`
- `hexagonoids`: `.devnotes/projects/06-publish-alignment/README.md` and
  `.devnotes/tickets/open/261227-repo-adopt-vibes-publish.md`

## Prerequisites (in `vibes-repo`)

- [ ] [261227-standards-publish-node-lockfile-refresh](261227-standards-publish-node-lockfile-refresh.md)
- [ ] [261227-standards-packed-artifact-verification](261227-standards-packed-artifact-verification.md)
- [ ] [261227-workflow-publish-topological-and-auth](261227-workflow-publish-topological-and-auth.md)
- [ ] [261227-workflow-publish-ci-modes](261227-workflow-publish-ci-modes.md)
- [ ] [261227-standards-publish-standalone-contract](261227-standards-publish-standalone-contract.md)

## Done when

- [ ] `neat-js` publishes via `@heygrady/publish` (`ciMode: "auto"`), retiring `beachball`,
  `neat-publish` scripts, custom `check-package-exports.mjs`, and `@commitlint/*`.
- [ ] `hexagonoids` publishes via `@heygrady/publish` (`ciMode: "auto"`), retiring
  `@changesets/cli`, `changesets/action`, and `@commitlint/*`, while preserving split
  `NEAT_EVOLUTION_TOKEN` / `GITHUB_TOKEN` auth.
- [ ] Friction discovered during both migrations is folded back into `vibes-repo` (`docs/field-notes.md`
  and skills).

## Log

- 2026-12-27: Filed from [project 11](../../projects/11-publish-alignment/README.md).
- 2026-12-30: Both `hexagonoids` (`feat/adopt-vibes-publish`) and `neat-js`
  (`feat/adopt-vibes-publish`) migrated to `@heygrady/publish@0.16.0` (`ciMode: "auto"`) and
  verified green (`hexagonoids`: 8 packages, 9 exports, 1 bin, catching a real undeclared dep in
  `hexagonoids-demo`; `neat-js`: 23 packages, 29 exports). Closed (completed).
