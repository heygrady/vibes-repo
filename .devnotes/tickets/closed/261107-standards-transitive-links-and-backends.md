---
title: Transitive cross-repo links and mixed Python build backends
status: closed
track: standards
created: 2026-11-07
updated: 2026-11-07
---

From tecmo's span-models (rig-core linked from vibes-model): (a) a linked package's own link
(rig-core to vibes-config, into vibes-repo) gets no `cross-repo-link` warning, so the second hop
is invisible; (b) vibes-config-py builds with hatchling and the rest with `uv_build`, so
`uv run --offline` failed until hatchling was cached: the policy should say one Python build
backend across linked packages (or a pkg-doctor warning for a mix).

## Done when

- [ ] `pkg-doctor links` / `cross-repo-link` follows a linked package's own links.
- [ ] `toolchain/references/dependencies.md` names the one-backend rule, or a check warns on a mix.

## Log

- 2026-11-07: filed from a tecmo report.
- 2026-11-09: backend half fixed as a plain bug: vibes-config-py builds with `uv_build`, the standard default (`pkg-doctor new`) and what rig-core and match-core use; no one-backend policy needed. Links half is 261109-standards-links-second-hop-visibility. Closed (completed).
