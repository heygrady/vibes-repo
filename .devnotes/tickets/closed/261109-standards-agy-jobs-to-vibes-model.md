---
title: "Move agy-jobs to vibes-model as a labeller-runtime skill: agy, codex, claude"
status: closed
track: standards
created: 2026-11-09
updated: 2026-12-21
---

Recommended, 2026-11-09 (domain-split watch; owner call pending, parked until then): agy-jobs belongs with the code it describes
(label-rig in vibes-model). A skill move, not a repo split; follow
`skills/code-organization/references/domains-to-repos.md`.

Reopen: the owner's call on 261109-standards-domain-split-watch, or a vibes-model session ready to take the skill.

Owner, 2026-11-09: "These are for labeling tasks. Supported labelers: agy, codex, claude. codex
and claude use the SDK but still need policies about how to run them efficiently for isolated
ephemeral tasks so that we're not spilling in unnecessary workspace context or other hidden
footguns. agy requires cli interface to work with account login (we do not support keys). It needs
it's own set of tricks for the same isolation." So the move widens: one skill (or one per
runtime) on running each labeller as an isolated, ephemeral task.

## Done when

- [x] Pointer ticket in vibes-model with the owner's scope (agy by CLI login, no keys; codex and claude by SDK; isolation for each); its session does the landing.
- [x] vibes-repo drops it: skills/README.md row, links from other skills, `.agents/skills` link.
- [x] Customers linking it get a pointer (cross-repo reach rule).
- [x] The skill's "Budget per call and red flags" table is made right in the same pass as the move, in whichever copy is live (merged from [261109-standards-agy-jobs-budget-table](../closed/261109-standards-agy-jobs-budget-table.md)): a table per effort (low and medium rows) with the measured rows and a source line (the run folders under football-scans `.archive/labels/continuation-model/miner/rounds/{s04,r04,r05}`).
- [x] The "Thinking tokens" cost line in Model, effort and cost agrees.

## Budget table fix (from the merged ticket)

Measured 2026-11-09 (football-scans continuation miner rounds, ten page pairs, gemini flash): the skill says healthy is 20 to 110 s and thinking under 15k, red flag over 120 s or 20k at low or medium; but medium took 130-218 s and 19-28k thinking tokens on every batch, each one clean turn with exactly ten `read_file` calls (no loop), and low took 24-29 s with 0 thinking. Every healthy medium batch is past the red flag, so the table gives a false alarm or gets ignored. Nothing in rig-core reads it (prose only). Change: a table per effort from those numbers; keep the loop signals that matter at any effort (model calls over 3, any tool step but a read inside the folder, cached input over 100k); say plainly that seconds and thinking are expectations per effort, checked by eye at the smoke batch. No enforcement code: the tool audit already catches a real loop. (The owner judged gemini too slow for that task and chose codex as bulk reviewer; this is about the table being right.)

## Log

- 2026-11-09: filed from the owner's call.
- 2026-11-09: owner approved the move and widened it to all three labellers; unparked.
- 2026-12-04: folded in [261109-standards-agy-jobs-budget-table](../closed/261109-standards-agy-jobs-budget-table.md) (backlog close-out, [triage report](../../reports/261204-backlog-triage.md)): its two boxes and the measurements are above.
- 2026-12-04: triage 2. Box 1 is done: vibes-model has the pointer `.devnotes/tickets/open/261109-skills-labeller-runtimes-from-vibes-repo.md` (open, not started; `skills/` there has no agy-jobs yet). Everything left waits on that session landing the skill, then vibes-repo drops its copy (size S here, M there). Next step: nothing in vibes-repo until vibes-model takes it; the owner can say whether to start it.
- 2026-12-21: closed. Folded into vibes-model's `label-rig` (`references/agy.md`), not a skill of its own; the state notes went to `disk-upkeep`, the budget table is per effort. No repo linked the skill.
