---
title: Rebase stock-vibes on the standard, keeping its GitHub mode
status: open
track: adoption
created: 2026-11-06
updated: 2026-11-06
---

stock-vibes seeded the standard (code organization, toolchain, quality tiers) but leans PR-centric:
two humans, GitHub issues for claims, PR -> CI -> merge in its `handoff` skill, ADRs with a
proposed/accepted gate. Owner (2026-11-06): stock-vibes "wants more GitHub ceremony, which is
opt-in and is not appropriate for most repos ... find the baby in that bathwater for how to do the
local agent style in addition to the GitHub PR+CI ceremony."

Owner (2026-11-06): "Rebase stock-vibes: Eventually. Parked ticket. We want this but stay on football scans as this is closer to the default we want. Relaxed. Single developer. Minimal repo and branch ceremony. stock-vibes is out of scope except for inspiration right now."

Also carries the code-rules switch: stock-vibes moves to the shared `packages/code-rules` copy when this unparks.

## Done when

- [ ] stock-vibes links the shared skills; its `handoff` becomes GitHub mode on top of `work-loop`.
- [ ] `skills/work-loop/references/github-mode.md` refined from what stock-vibes actually does.
- [ ] Its ADR process and the "decided when written" model reconciled (two humans).
- [ ] stock-vibes switches to the shared code-rules copy (moved from the code-rules ticket).
- [ ] Its local-agent path (trunk or worktree, commit-everything) works alongside PRs.

## Log

- 2026-11-06: filed.
- 2026-11-06: parked by the owner (see quote above); not on the board's Now.
- 2026-11-06: reopened as next after text-geometry. Owner: "Tomorrow (next): stock-vibes."
