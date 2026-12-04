---
title: "vibes-store: one policy for how every repo stores, reads and moves data (DuckDB, Arrow, Parquet)"
status: open
track: standards
created: 2026-12-03
updated: 2026-12-03
---

Owner, 2026-12-03: "vibes-store would define how we work with stores broadly. This would
establish the policy. Like, 'we use duckdb' helps drive the use of arrow ... This is an area where
we can often make mistakes and duckdb establishes a more consistent policy for how we store and
manage our data." Proposal, inventory of four repos and open questions:
[projects/07-store-policy/proposal.md](../../projects/07-store-policy/proposal.md).

## Done when

- [x] Proposal drafted for the owner's review (no skill, package or code changed anywhere).
- [ ] Owner answers the open questions (proposal section 5).
- [ ] `vibes-store` skill written in `skills/` with references (reach, datasets, moving,
      secrets-budgets); each recipe verified against the pinned DuckDB.
- [ ] `local-upkeep` and `archive-upkeep` point at it; `layer-store`'s generic half moved from
      vibes-model (its own ticket there).
- [ ] Migration tickets in football-scans, stock-vibes (an ADR superseding ADR 0003's DuckDB
      sentence; `storage:status`), vibes-model users; tecmo by touch.

## Log

- 2026-12-03: filed with the proposal (on the shared hot branch docs/relays-no-cycle). Read: stock-vibes ADRs 0003, 0008,
  0013, contract market-cache 1.4, data-pull; vibes-model `layer-store`, `label-dataset`,
  `model-package` data-access; the three upkeep skills; football-scans and tecmo storage docs.
