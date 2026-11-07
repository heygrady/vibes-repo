---
repo: football-scans
skills: [work-loop, board-upkeep, test-doctor]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-07
---

Board triage and backlog burn-down on the block-store, paddle-ocr and keyed-sources tracks, plus a
new project plan (paddle-balanced base, feed contract, coherence rubric) and a first tool for it.

## Helped

- "Stop and ask only for the stop list" let me close, park and supersede 16 tickets and write the
  plan without a check-in; the owner's open questions went into the project instead.
- Measuring before planning (a quick store query) turned a vague 75% rubric into a baseline in
  the plan, and the scratch query became the first ticket's tool the same session.

## Friction

- Closing or parking a ticket means status, `git mv` and fixing every link (open/ to closed/,
  sibling bare links). I wrote a throwaway mover script; two delegates did the same with sed and
  one briefly clobbered board.md. A `devnotes move <id> <status>` tool would save each agent this.
- The board-upkeep delegate wrote row summaries from slugs without opening the tickets (one was
  wrong). The brief should say to give each new ticket's summary, or the skill should say to open
  each ticket it adds to the board.
- The commit pass found the tree already committed by other agents' passes, which is fine, but
  it means my "board then commits" ordering was not what landed my files.

## Wrong or out of date

- None found.

## Suggested polish

- board-upkeep: "Open every ticket you add to or reword on the board; never write a summary from
  its slug."
- devnotes tooling: a move-ticket command (status, folder, links) used by board-upkeep.
