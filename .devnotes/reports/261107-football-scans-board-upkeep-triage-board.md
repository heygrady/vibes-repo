---
repo: football-scans
skills: [board-upkeep]
agent: sonnet (low), board upkeep pass
date: 2026-11-07
---

Bring board.md in step after a triage (closed, parked, new tickets, header).

## Friction

The brief gave step order but no summaries for the six new tickets; I wrote them from slugs without opening the tickets. board-upkeep has no step for "check every board link resolves per folder" beyond the generic link check; an ls loop over board links caught the moves.

## Suggested polish

Add to board-upkeep step 4: after a triage, loop over every ticket link on the board and test the file exists.
