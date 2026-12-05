---
title: "agy-jobs: the budget table is wrong for medium effort, and nothing enforces it"
status: closed
track: standards
created: 2026-11-09
updated: 2026-12-04
---

Filed from football-scans' agy primer (section 5). The skill is moving to vibes-model
(261109-standards-agy-jobs-to-vibes-model): land this in whichever copy is live.

## Why

`skills/agy-jobs/SKILL.md` "Budget per call and red flags" says healthy is 20 to 110 s and thinking
under 15k, red flag over 120 s or 20k at low or medium. Measured 2026-11-09 (continuation miner
rounds, ten page pairs, gemini flash): medium took 130-218 s and 19-28k thinking tokens on every
batch, each one clean turn with exactly ten `read_file` calls (no loop); low took 24-29 s with 0
thinking. So every healthy medium batch is past the red flag, and the table gives a false alarm
or gets ignored. Nothing in rig-core reads it either (no seconds or thinking check in
`rig_core`), so the table is prose only.

The owner judged gemini too slow for this task and chose codex as bulk reviewer; this is about
the table being right, not about gemini.

## Change

Make the table per effort (low and medium rows, from the numbers above), keep the loop signals
that matter at any effort (model calls over 3, any tool step but a read inside the folder, cached
input over 100k), and say plainly that seconds and thinking are expectations per effort, checked
by eye at the smoke batch. No enforcement code: the tool audit already catches a real loop.

## Done when

- [ ] table per effort with the measured rows and a source line (the run folders under football-scans `.archive/labels/continuation-model/miner/rounds/{s04,r04,r05}`)
- [ ] "Thinking tokens" cost line in Model, effort and cost agrees

## Log

- 2026-11-09: filed (football-scans session).
- 2026-12-04: closed (superseded): merged into [261109-standards-agy-jobs-to-vibes-model](../open/261109-standards-agy-jobs-to-vibes-model.md). Its boxes and measurements are carried there. Backlog close-out ([triage report](../../reports/261204-backlog-triage.md)).
