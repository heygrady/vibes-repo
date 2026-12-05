---
title: "repo-doctor link and pin rewrite only some declaring workspaces; pin --latest misses new tags"
status: closed
track: standards
created: 2026-12-03
updated: 2026-12-04
---

From tecmo-super-bowl (report, 2026-12-01). A plain bug, seen three ways, all ending in
`uv lock`: "Requirements contain conflicting URLs" (uv refuses one package from two sources in a
workspace, so a Python link or pin is all-or-nothing):

- `link ../football-scans/packages/documents-reader` rewrote three of the four workspaces that
  declare it and left `packages/article-corpus` on the git tag; `--to packages/article-corpus`
  finished it.
- `pin block-type-contract --tag block-type-contract@0.3.0` rewrote
  `tools/scouting-report-mining` and left `packages/article-corpus` at 0.2.0.
- `pin --latest` said "every pinned package is at its host's newest tag" while the host had
  `embeddings@0.3.0` and `block-type-contract@0.3.0`, even after `git fetch --tags` there.

Not verified: why `packages/article-corpus` is skipped (a different `[tool.uv.sources]` layout?)
and how `--latest` reads the host's tags. `repo-doctor links` finds all four, so `link` and `pin`
should use the same discovery.

Also proposed: in a uv workspace, siblings of a git-pinned package resolve at that package's ref,
so `pin` moves every package the consumer pins from the same host to one tag, or warns.

Burndown: a prerequisite of [261204-repo-vibes-upgrade](../parked/261204-repo-vibes-upgrade.md), which
leans on `pin --latest` (project [08-git-practices](../../projects/08-git-practices/README.md)).

## Done when

- [x] `link` and `pin` rewrite every workspace `links` finds, tested with a fixture whose sources
      tables differ in layout.
- [x] `pin --latest` sees a newly published host tag (test).
- [x] Sibling tags pinned together, or a warning.

## Log

- 2026-12-03: filed from the reports sweep (`261201-tecmo-repo-doctor-link-partial`).
- 2026-12-04: folded into the git-practices burndown as a prerequisite of 261204-repo-vibes-upgrade (owner, "Yes"). Checked against the code: sibling pinning exists (`pinSet`, `pinMany` refuse a split set; ops tests cover it), so the third box is likely done; `pinLatest` reads the host checkout's local tags with no fetch (by design, documented). Not verified: the skipped declarer and a fixture with differing sources layouts (no such test in `tests/links`). Stays open.
- 2026-12-04: verified with `tests/links/every-declarer.test.ts` (four workspaces, four layouts: inline source, quoted key with trailing comment, extras-only, dependency group, one on the root source). Root cause of the skipped declarer: `tableKeys` (behind `externalSources`) missed a quoted key (`"rig-core" = ...`), so `pin` and `link` never saw that workspace; fixed in `src/toml.ts`. `pin --latest` picks up a tag published after the first pin (test). Sibling pinning already held (`pinSet`, ops tests). Closed.
