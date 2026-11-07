---
title: Port stock-vibes' code-rules as the first shared package
status: closed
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

- [x] code-rules lives here as a workspace, with the toolchain (Vite+, Yarn) that brings.
- [x] Ownership map read from a place every customer can have (AGENTS.md table or
      `docs/code-organization.md`), not stock-vibes' doc path.
- [x] football-scans runs it through `yarn link` in `yarn check`.
- [x] stock-vibes switches to the shared copy: moved to the parked [261106-adoption-stock-vibes](../parked/261106-adoption-stock-vibes.md).

## Log

- 2026-11-06: filed.
- 2026-11-06: ported to `packages/code-rules`, generalized: checks the directory it runs in; the
  ownership map comes from `code-rules.json` `ownershipDoc`, else `docs/code-organization.md`, else
  `AGENTS.md`. This repo now has its toolchain (Vite+, Yarn, Node 24): `yarn check` is vp check plus
  code-rules, `yarn test` is vitest (25 tests green); AGENTS.md has a Packages table. football-scans
  runs it via `yarn link --private` plus a `"*"` devDependency in its `yarn check`: green (0 errors,
  13 warnings) after fixing 4 deep imports and recording one size exemption. Three items ticked.
  Only the stock-vibes switch is open; kept here, it lands with
  [261106-adoption-stock-vibes](../parked/261106-adoption-stock-vibes.md).
- 2026-11-06: closed. The stock-vibes switch moved with the parked rebase ticket (owner parked it: stock-vibes is out of scope except for inspiration).
