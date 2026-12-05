---
title: "vibes-store: one policy for managing data, a tool per job (Parquet, DuckDB, Arrow, SQLite, Neon)"
status: closed
track: standards
created: 2026-12-03
updated: 2026-12-04
---

Owner, 2026-12-03: "vibes-store would define how we work with stores broadly. This would
establish the policy. Like, 'we use duckdb' helps drive the use of arrow ... This is an area where
we can often make mistakes and duckdb establishes a more consistent policy for how we store and
manage our data." Proposal, inventory of four repos and open questions:
[projects/07-store-policy/proposal.md](../../projects/07-store-policy/proposal.md).

## Done when

- [x] Proposal drafted for the owner's review (no skill, package or code changed anywhere).
- [x] Owner answers the open questions (proposal section 5): all accepted, with the frame changed
      to "manage our data properly", a tool per job (proposal, Decisions).
- [x] `vibes-store` skill written in `skills/` with references (reach, datasets, moving; secrets
      in reach, budgets in moving); each recipe verified against the pinned DuckDB, except
      `hf://` on a private repo (marked not yet run).
- [x] `local-upkeep` and `archive-upkeep` point at it.
- [x] `layer-store`'s generic half moved from vibes-model (2026-12-04, joined there on `fix/relay-push`).
- [x] Migration tickets in football-scans, stock-vibes (an ADR superseding ADR 0003's DuckDB
      sentence; `storage:status`), vibes-model users; tecmo by touch. (stock-vibes: ADR 0019 and its tickets;
      football-scans and vibes-model: pointer tickets filed 2026-12-04, their own work; tecmo by touch.)

## Log

- 2026-12-03: filed with the proposal (on the shared hot branch docs/relays-no-cycle). Read: stock-vibes ADRs 0003, 0008,
  0013, contract market-cache 1.4, data-pull; vibes-model `layer-store`, `label-dataset`,
  `model-package` data-access; the three upkeep skills; football-scans and tecmo storage docs.
- 2026-12-04: owner accepted section 5 and changed the frame: "The goal is to make it our policy to
  manage our data properly", a tool per job rather than one engine. Skill written
  (`skills/vibes-store/`, core tier). Recipes run against DuckDB 1.4.2 in Python and Node over
  stock-vibes' cache, R2 and a Neon dev branch (read-only attach confirmed), and a public HF
  dataset. stock-vibes keeps Neon strings in `.env.local` (Neon CLI's file); the skill says
  loaders read `.env` and `.env.local`.
- 2026-12-04: owner: "Makes sense, let's do it". vibes-store's datasets.md took the tiers, words, versions and names, retire, files, working-store budget, DuckLake and anti-patterns; moving.md took backups and transfers. vibes-model's layer-store keeps the corpus words, layer packages, page reads, the GPU box and adoption. Manifest alignment: planned as a pilot then a burndown (owner), football-scans first.
- 2026-12-04: manifest alignment planned: [manifest-burndown.md](../../projects/07-store-policy/manifest-burndown.md) (about 120 hand-written writers in football-scans, eight families; rule: new versions only, readers accept both; a shared writer in rig_core; pilots rapid-coverage and rig_core.dataset.build; a burndown by package for terra and sonnet). Three decisions wait on the owner.
- 2026-12-04: owner: a `vibes-store` Python package, not rig_core; rapid-coverage first; "Block-store is a good example. Stock-vibes has a market-store ... that's kind of what we're trying to formalize here"; migrate off old shapes rather than leave them. `packages/store` landed (PR #131, `store@0.1.0`: the manifest). Pilot 1 (rapid-coverage) done in football-scans, not landed (another session's branch is open there). Store package proposal drafted from a block-store / market-store comparison: [store-package.md](../../projects/07-store-policy/store-package.md), three decisions for the owner.
- 2026-12-04: owner settled the store package (one per repo, template, conformance), library v1's scope, manifest homes ("Rules that create overkill ... are bad policy"), names, and the catalog where its readers are. Library v1 landed (PR #137, `store@0.2.0`). Plans: [block-store-adoption.md](../../projects/07-store-policy/block-store-adoption.md) here; market-store's in stock-vibes (`261204-data-market-store-on-vibes-store`). football-scans releases last, coordinated with the owner.
- 2026-12-04: triage 2. The last box is half done: stock-vibes has its ADR (0019 superseded the DuckDB query line; stock-vibes ticket `261204-data-market-store-on-vibes-store` closed) and `261204-data-publish-vibes-stores` open; football-scans and vibes-model have no vibes-store ticket (grep of their tickets), tecmo by touch. Size S here: file a pointer ticket in football-scans (block-store adoption, plan in [block-store-adoption](../../projects/07-store-policy/block-store-adoption.md); it releases last, with the owner) and one in vibes-model (users of the manifest); then close.
- 2026-12-04: closed. Pointer tickets filed, uncommitted (their sessions commit them): `~/projects/_fun/football-scans/.devnotes/tickets/open/261204-block-store-vibes-store-adoption.md` and `~/projects/vibes-model/.devnotes/tickets/open/261204-skills-vibes-store-adoption.md`, each linking the skill, the `store` package, stock-vibes ADR 0019 and the plan, saying it is that repo's own work. The adoption itself (block-store, manifest burndown) continues in the plan under `projects/07-store-policy/`.
