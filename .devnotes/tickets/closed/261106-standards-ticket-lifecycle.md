---
title: Ticket lifecycle: parked reopen condition, closed reasons, reuse first
status: closed
track: standards
created: 2026-11-06
updated: 2026-11-07
---

Survey idea 3. board-upkeep and `skills/work-loop/references/devnotes.md` already have a parked folder, but no reopen condition, no completed/cancelled/superseded distinction, and no reuse-first rule. Only the gap is ticketed.

Owner (2026-11-06): "ticket the ones that are in line with our philosophy and are clearly additive and good common sense to adopt and inline with broader community concensus of process that works. Park the idea that are good as optional clamps that make more sense once your strap on a collaboration platfom like github and additional developers requiring a pr ceremony."
Tests (owner): "effective documentation -- capture enough that it's useful"; "avoid tedium and pointless ceremony for no one"; "embrace what helps -- if traceability is easy and helpful then add that in; if it's noisy and wasteful then delete it or skip it."

## Done when

- [x] devnotes.md and board-upkeep: a parked ticket states its reopen condition.
- [x] Closed tickets say completed, cancelled or superseded (and by what).
- [x] board-upkeep: "reuse a matching ticket before filing a new one".

## Log

- 2026-11-06: filed from the owner's decisions on [the survey](../../projects/01-repo-survey/README.md).
- 2026-11-06: from the board-upkeep report: also say where a parked ticket's reopen condition goes (a `reopen:` frontmatter field or a `## Reopen when` section; pick one).
- 2026-11-07: Closed (completed). devnotes.md Tickets: reuse first (grep open and parked), a parked ticket's `Reopen: <condition>.` line under the intro (the form the three parked tickets here already use; picked over a frontmatter field), and the closing log line `Closed (completed | cancelled: why | superseded by [id])`. board-upkeep step 3 follows them. Older closed tickets are not backfilled. agents-doctor needs nothing; the conventions live in the skill.
