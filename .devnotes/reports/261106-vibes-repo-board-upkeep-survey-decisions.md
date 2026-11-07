---
repo: vibes-repo (run from football-scans)
skills: [board-upkeep]
agent: Sonnet 5.5, board upkeep
date: 2026-11-06
---

Turned the owner's survey decisions into 9 open tickets, 4 parked, one closed, plus README, board, tracks and log.

## Helped

The happy path (tickets, board, track, log, link check) mapped one to one onto a big brief.

## Friction

- The parked folder and status exist, but nothing says a parked ticket needs a reopen condition, so I put it in the "Done when" as "Reopened when" and in prose; the lifecycle ticket should settle where it goes.
- No template note for a ticket that restates the same owner quote in nine files; I repeated the filter quote per the brief, which is noisy. A project-level decisions section plus a link would do.
- macOS sed needs `-i ''`; a failed `sed -i` in an `&&` chain silently skipped my python edits until I noticed.
- Closed-ticket moves: the skill says fix links, but log lines by other agents also pointed at the old path; I fixed the path only.

## Wrong or out of date

None.

## Suggested polish

Add to board-upkeep: a parked ticket carries a "Reopen when" line; note that BSD sed needs `-i ''`; allow tickets to link a shared owner quote rather than repeating it.

## Addressed

- 2026-11-06: reopen-condition placement added to [261106-standards-ticket-lifecycle](../tickets/open/261106-standards-ticket-lifecycle.md). The repeated quote came from the brief, not the skill: briefs should link the decision record instead of asking for the quote in every ticket (field note).
