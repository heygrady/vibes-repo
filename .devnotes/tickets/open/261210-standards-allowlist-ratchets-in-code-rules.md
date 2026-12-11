---
title: "Hand-written 'only shrinks' allowlist guards become code-rules custom rules with a baseline"
status: open
track: standards
labels: [code-rules, tests, guards]
created: 2026-12-10
updated: 2026-12-10
---

tecmo has about 30 guard tests (`*guard*test*`), each with its own JSON allowlist and its own
"only shrinks / ceiling" logic (`archive_link_literals.json`, `archive_only_roots.json`,
`label-readers.json`, `printed-name-readers.json`, `coreference_current_guard.json`,
`direct-readers.json`, `raw_marker_readers.json`, ...); football-scans has 2. On 2026-12-10 one
batch of deletions broke six at once, and a hand rewrite of the code-rules baseline broke a
seventh. code-rules already has the ratchet: findings, a baseline that only shrinks, `off` with a
ticket.

## Plan

1. A code-rules custom rule kind: a pattern (regex or ast-grep) over a file glob, a message, and
   the shared baseline; declared in `code-rules.json` (no code per rule).
2. Port tecmo's guards one by one; each port deletes its test and its JSON.
3. Stale entries (deleted files) drop out of the baseline by `code-rules baseline`, not by hand.

## Done when

- [ ] The rule kind exists with tests and docs; tecmo's guards are ported or have a stated reason
      to stay a test.

## Log

- 2026-12-10: filed from tecmo's domain review (CI-speed session).
