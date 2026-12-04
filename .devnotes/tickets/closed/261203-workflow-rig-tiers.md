---
title: "Rig tiers: skills name low, mid and high tiers for any driving rig, always the latest model"
status: closed
track: workflow
created: 2026-12-03
updated: 2026-12-04
---

The skills name Claude models as roles; the operator may drive from Claude Code, Codex, agy or
another harness, and models should always float to the newest release. Plan, owner's words and
phases: [projects/06-rig-tiers](../../projects/06-rig-tiers/README.md).

## Done when

- [x] One home for the policy: `skills/delegate/references/rigs.md` (prerequisites, tiers per
      rig, always the latest release, effort); delegate and commit-everything in tiers.
- [x] vibes-repo's skills say tiers, not models; deprecated models gone; Claude-only mechanics
      labelled (phase 2, survey in the project's reports).
- [x] vibes-model's `REVIEWERS` floats to the newest release by tier, with a drift check (phase 3,
      its own ticket there).
- [x] stock-vibes pinned and its AGENTS.md in tiers, as the integration example (phase 4).
- [x] The adapters map (`skills/delegate/references/adapters.md`); relays labelled as the Claude
      adapter; the owner answered the workers question (relay is Claude's word; the rig decides).
- [x] Relays for Codex and agy (phase 5): Codex agent definition, agy swarm brief, Claude worker (vibes-model #72); network open for Codex workers. vibes-repo runs no workers by design: no rig-core dependency (it would be a cycle through vibes-config; owner, 2026-12-03).
- [x] Where an unlisted rig names its tiers (project README).

## Log

- 2026-12-03: filed. Phase 1 on `docs/rig-tiers` (3c302fd, f55743e); the always-latest rule added
  to rigs.md after the owner's note on upgrades. Survey by a haiku (low) agent in the project's
  reports.
- 2026-12-03: adapters map added (subagent, agent definition, worker, relay per rig; agy calls
  subagents swarms, Codex subagents presumed). agent-workers speaks in tiers and a generic relay;
  the template renamed `relay-agent.claude.md`.
- 2026-12-03: phase 2: skills say tiers (survey bucket A fixed, hydrogen examples for flash, Claude-only
  mechanics labelled, adapters linked); the owner decided an unlisted rig names its tiers in AGENTS.md.
- 2026-12-03: phases 3 and 4 done. vibes-model PRs #66 and #68: tier, family-effort and
  host-rig names; off-policy names raise unless a reason is given (recorded in the manifest); a
  central SKIPPED list; `rig-core reviewers --check`. stock-vibes PR #110 (skills and flow
  pins, AGENTS.md in tiers). vibes-package PR #5 (tier sweep). vibes-repo PRs #104, #108, #110
  (rigs.md naming levels, host rig, skip list, host markers) and #106 (vibes-flow done-commit
  subject lowercase, which had stopped stock-vibes' landing). Left: the vibes-model docs sweep
  (survey `261203-model-name-survey-model-package.md`), relays for Codex and agy (phase 5),
  `--reason` on `worker --detach` and `schedule`, and setting `RIG_CORE_PROVIDER` per worker so
  nested rigs don't both match.
- 2026-12-04: closed (completed). All five phases landed: vibes-repo PRs #104, #106, #108, #110, #112, #114 (tier-effort sweep), #116 (cross-rig relays), #118; vibes-model #66, #68, #70, #72, #74; vibes-package #5, #6; stock-vibes #110 and the skills ^0.12.0 bump riding feat/news-in-replay. vibes-package stays on skills 0.7.6 by the owner's choice (no rollout everywhere). vibes-repo runs no workers by design (no rig-core dependency).
