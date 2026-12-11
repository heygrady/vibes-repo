---
title: "repo-doctor pin: move a workspace-sibling set in one step, every member"
status: open
track: standards
created: 2026-12-10
updated: 2026-12-10
---

Found in wave 0 of the job-health burndown
([261210-workflow-job-health-burndown](261210-workflow-job-health-burndown.md)), tecmo, 2026-12-10.

1. **`vibes:upgrade` stops on a set.** `repo-doctor pin --latest` refused: "host-core would be
   pinned at both host-core@0.6.0 and rig-core@0.20.2: pin its set by name (pin match-core).
   Nothing was pinned." Refusing beats a half pin, but `--latest` knows the set: it should pin
   the set at the one tag itself (the `rig-core@X` tag every sibling rides), so `vibes:upgrade`
   needs no hand step in a repo that pins host-core directly beside rig-core.
2. **`pin match-core` missed a member.** In tecmo it moved three of four `match-core` sources and
   left `packages/article-corpus/pyproject.toml` at `rig-core@0.20.0` (a member that depends on
   match-core but not rig-core or host-core); uv then refused two URLs. Every member naming the
   package moves, or the pin refuses before writing.
3. **A consumer blocked by a published package's own tag** (tecmo's pins behind football-scans'
   `block-store`): now a cross-repo rule (`linking-and-pinning.md`, "A published package names no
   tag for a third repo's package"). A `repo-doctor check` warning for a published package (one
   with a tag other repos pin) that names a git source for another repo's package would catch it
   before a consumer does; the warning would earn its place only if it can tell published
   packages apart from local ones.

## Done when

- [x] `pin --latest` moves a sibling set at one tag, with a test on a fixture with host-core
  pinned directly beside rig-core.
- [x] `pin <name>` moves every member's source for the set, with a test for a member that names
  only one sibling.
- [x] `pin` moves the root `override-dependencies` set lines with the sources (test on a fixture).
- [ ] Decide item 3 (warning or not) and record it here.

## Log

- 2026-12-10: filed from the tecmo wave 0 upgrade (lead).
- 2026-12-11: hit again moving tecmo to `rig-core@0.22.1`: `pin match-core --tag` moved 20 of 21
  pins and missed `packages/article-corpus` a third time. New need: a repo now names the vibes-model
  set in root `override-dependencies` too (cross-repo skill, "The consumer decides the shared set"),
  so `pin` moves those lines with the sources, or the lock refuses.
- 2026-12-11: fixed (repo-doctor, uncommitted). The article-corpus miss: `sourceManifests` and
  `pyUsers` skipped any uv member with a `package.json` beside its `pyproject.toml`
  (article-corpus has both), so its source was never a holder. Now every pyproject member counts;
  `pinMany` also refuses and restores when a member is left at another tag. `pin --latest` lets a
  set's tag outrank a sibling's own older newest tag (host-core). `pin` moves root
  `override-dependencies` lines (`%40` tags). Tests: `tests/links/pin-sets.test.ts`. Item 3 stays
  undecided.
