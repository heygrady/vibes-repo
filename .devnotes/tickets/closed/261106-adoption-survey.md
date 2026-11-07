---
title: Survey the other repos - who adopts, what to borrow
status: closed
track: adoption
created: 2026-11-06
updated: 2026-11-06
---

Owner (2026-11-06): "There are a lot of good repos here that are managed the way I like."
Owner (2026-11-06): "Have a sonnet agent collect whatever you're looking for... define that ticket and be clear what we would do with that information. We should know why we're doing it and what we will do as a result."

## Why

The standard was drawn from three repos (stock-vibes, football-scans, aps-mls-mpm). The owner's
other repos may have solved things the skills do not cover yet (scoped sessions, spikes, package
scaffolds, testing and naming conventions, per-package agent stubs), or do things the skills
contradict. Repos with agent docs: tecmo-super-bowl, neat-js, tone-studio, aps-mls-mpm,
world-game-design, webgpu-torch-experiment, blog. Leads: tone-studio (`work-session`,
`spike-workflow`, `create-package`, context map, per-package stubs), aps-mls-mpm
(`domain-organization.md`, `production-imports.md`), stock-vibes (`templates/`, `yarn new`,
quality tiers).

## What we collect

Per repo: its agent docs and skills, toolchain, tracking system, conventions worth keeping,
read-only `pkg-doctor` and `code-rules` results, and how far it is from the standard. Output:
`.devnotes/projects/01-repo-survey/README.md`. A Sonnet agent is collecting it now.

## What we do with it

- (a) Each idea worth borrowing becomes a ticket on the right track, or is dropped with a reason.
- (b) Each repo gets an adoption call (adopt now / later / leave) that orders future customer work.
- (c) Anything that contradicts a skill gets a ticket or a field note.

The owner reads the report async and picks.

## Done when

- [x] Report written at `.devnotes/projects/01-repo-survey/README.md`.
- [x] The owner's picks become tickets.

## Log

- 2026-11-06: filed with leads.
- 2026-11-06: rewritten with why, what we collect and what we do with it; Sonnet agent collecting.
- 2026-11-06: closed as completed. Report written; owner decisions and the tickets they produced are in the [decisions section](../../projects/01-repo-survey/README.md).
