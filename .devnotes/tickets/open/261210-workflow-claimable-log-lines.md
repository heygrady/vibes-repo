---
title: "vibes-flow: another session's appended log lines should not block a ceremony"
status: open
track: workflow
labels: [vibes-flow, devnotes]
created: 2026-12-10
updated: 2026-12-10
---

On 2026-12-10 football-scans' ceremony refused four times on `.devnotes/log/<today>.md` lines
another session had appended and not committed (tecmo's 5090 booking lines). Each time the fix
was to commit them by hand. Appended-only changes to today's log are always safe to commit: the
ceremony could commit them itself (`docs(devnotes): log`), keeping the refusal for other unclaimed
devnotes edits.

## Done when

- [ ] An append-only change to today's log is committed by the ceremony; other unclaimed devnotes
      still refuse; tests.

## Log

- 2026-12-10: filed from tecmo's domain review (CI-speed session).
