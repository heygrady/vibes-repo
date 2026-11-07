---
repo: football-scans
skills: [work-loop]
agent: Sonnet 5.5 (default effort), delegated coverage-check agent
date: 2026-11-07
---

Coverage checks on three TSN OCR tickets (weekly gaps, fantasy, 2026) from the block store, then ticket closing.

## Friction

- The brief asked for a summary file in `.local/work/tsn-coverage/`, but the Write tool refused it ("Subagents should return findings as text, not write report files"). The harness rule and a brief asking for a results summary on disk collide. I returned the summary in the report and left only the per-source TSVs on disk.
- Closing a ticket and fixing its links: a `grep -rl ... | grep -v '^./board.md'` exclusion silently failed because `grep -rl .` prints paths without the `./` prefix, so a sed rewrote board.md, which the brief said not to touch. I caught it and reverted, but a "do not edit X" rule is easy to break with a bulk sed.

## Suggested polish

- In the work-loop skill's close-a-ticket step, say to run the link grep and the sed over an explicit file list that excludes the board, and to check `git diff` on the board afterwards.
- Where a skill hands a delegate a "write a summary/results file" step, say whether the delegate may write it or must return it in the report.
