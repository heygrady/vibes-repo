---
repo: football-scans
skills: [work-loop, test-doctor, board-upkeep, commit-everything]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-06
---

Finish the TSN page batch (69 sources OCR'd on the 5090, stored in the block store) by the work
loop, joined mid-task from the onboarding paste.

## Helped

- The triage rule ("hot or not yours to finish: ticket it on that track's Now and move on") fit
  exactly: `yarn check` was red only in files the documents agent had touched two minutes earlier
  (ruff in a new package, ty in block-store `units.py`). One Now bullet, no edits to their files.
- "Run board upkeep before the commit pass" kept the ordering obvious.
- test-doctor's "Document: a clear goal the doc does not state" pushed me to test a bug fix that
  had shipped without a test (a suffixed source name broke the year parse).

## Friction

- The onboarding paste arrived with its `<track>` and `<ticket or task>` placeholders unfilled,
  mid-task. Nothing in work-loop says what to do then; I took the lanes and tickets I was already
  on. Worth a line.
- Another agent's commit pass committed my in-progress fix (`d440cda`) while I was still working
  on it. Harmless here, but "commit everything, every agent's changes" means a half-made change
  can land in a commit; the work loop could say to keep a change green at every save.
- The board-upkeep delegate (Sonnet, low) left a ticket open on a fact it could not see (a
  re-ingest done earlier in my session) and skipped the diagnostic format because it did not read
  `references/diagnostics.md`. The brief said "then write the diagnostic report", but the skill
  doesn't point the delegate at the reference.

## Wrong or out of date

- None found.

## Suggested polish

- work-loop, step 1: "If your brief's track or task is a blank placeholder, carry on with the
  track and ticket you are already on, and say so in the final report."
- board-upkeep: link `work-loop/references/diagnostics.md` at its end, so a delegate told to
  "write the diagnostic report" finds the format.
- work-loop, Delegate the ceremony: tell the working agent to put every fact the delegate can't
  check from files into the brief ("X was re-ingested at 4 pm: N written").
