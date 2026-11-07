---
title: Port stock-vibes' code-rules as the first shared package
status: open
track: standards
created: 2026-11-06
updated: 2026-11-06
---

stock-vibes' `tools/code-rules` (TS) makes the code-organization skill mechanical: file size
(warn 300, fail 500, exemptions in `code-rules.json`), import boundaries, dependency direction,
re-exports, single-module folders, bucket names, ownership map. Every customer should run the same
checks. football-scans has three files over 500 lines today (`tools/rented-gpu/rented_gpu.py`
970, `tools/rented-gpu/jobs/marker_pool.py` 658, `packages/block-store/tests/test_block_store.py`
601), so it would start with exemptions or splits.

Owner (2026-11-06): "For sharing the packages, use yarn link ... We'll cross that bridge when we
come to it."

## Done when

- [ ] code-rules lives here as a workspace, with the toolchain (Vite+, Yarn) that brings.
- [ ] Ownership map read from a place every customer can have (AGENTS.md table or
      `docs/code-organization.md`), not stock-vibes' doc path.
- [ ] football-scans runs it through `yarn link` in `yarn check`.
- [ ] stock-vibes switches to the shared copy (with its rebase ticket).

## Log

- 2026-11-06: filed.
