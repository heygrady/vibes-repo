---
repo: football-scans
skills: [work-loop, toolchain, package-create]
agent: claude-sonnet-5-5 (default), working agent
date: 2026-11-06
---

Resolved how portal-linked shared packages depend on each other; wrote the rule into the skills and adopting.md.

## Helped

- The ticket linked the originating report, so the problem and the owner's decision were clear without searching.
- pkg-doctor kept `workspace:*` as the only internal form, so the answer needed no tool change.

## Friction

- Ticket's recommendation (`"*"` plus an exemption in pkg-doctor) contradicted the owner's later decision; a scratch test settled it quickly, but the ticket text had to be rewritten.
- The ticket said "resolve it" without noting football-scans already linked all four packages, so the customer side was a no-op.
- `git-hooks` still dynamic-imports publish (opt-in by config), which reads oddly beside a hard dependency; left as is.

## Wrong or out of date

- toolchain "Sharing across repos" called the Python question open; package-create step 5 omitted `[tool.uv.sources]`. Both fixed.

## Suggested polish

- adopting.md could list per-package dependencies in a small table as packages gain deps.

## Addressed

- 2026-11-06: the friction was in the ticket brief (a recommendation the owner then overruled, a missing note that football-scans was already linked), not a skill; the two wrong lines were fixed in the same pass. Lesson for briefs: say what is already in place.
