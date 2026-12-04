---
title: "Rig tiers: skills name low, mid and high tiers for any driving rig, always the latest model"
status: open
track: workflow
created: 2026-12-03
updated: 2026-12-03
---

The skills name Claude models as roles; the operator may drive from Claude Code, Codex, agy or
another harness, and models should always float to the newest release. Plan, owner's words and
phases: [projects/06-rig-tiers](../../projects/06-rig-tiers/README.md).

## Done when

- [x] One home for the policy: `skills/delegate/references/rigs.md` (prerequisites, tiers per
      rig, always the latest release, effort); delegate and commit-everything in tiers.
- [x] vibes-repo's skills say tiers, not models; deprecated models gone; Claude-only mechanics
      labelled (phase 2, survey in the project's reports).
- [ ] vibes-model's `REVIEWERS` floats to the newest release by tier, with a drift check (phase 3,
      its own ticket there).
- [ ] stock-vibes pinned and its AGENTS.md in tiers, as the integration example (phase 4).
- [x] The adapters map (`skills/delegate/references/adapters.md`); relays labelled as the Claude
      adapter; the owner answered the workers question (relay is Claude's word; the rig decides).
- [ ] Relays for Codex and agy (phase 5).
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
