---
repo: football-scans
skills: [work-loop, package-create, code-organization, board-upkeep]
agent: claude-opus-5-5 (low), working agent
date: 2026-11-06
---

Recorded four owner policy answers (id standard, page admission, one label dataset, context
customers), then started bridge stage A: multi-page documents in block-store, a new
`packages/documents` (tecmo v8 baseline import, unit comparison, crosswalk), first sample run.

## Helped

- work-loop "Approval": the owner's softly put answers ("Probably this is slowing down",
  "Skip policy belongs here") were decisions; recorded with quotes and acted on without a prompt.
- package-create's happy path (`yarn pkg-doctor new py ...`) gave a registered workspace in one
  command; the ownership-map step reminded me of the AGENTS.md row.
- code-rules' `import-boundary` error caught deep imports into block-store at once and pointed
  at the fix (a public `__init__`).
- Delegating board upkeep let me stay on the code and the numbers.

## Friction

- code-rules wants cross-workspace imports through the package `__init__`, but a sibling rule
  warns about `__init__.py` files that "only import and list `__all__`" (`re-exports` warn on
  keyed-sources). The two read as contradictory: one demands a re-export surface, the other flags
  it. I wrote block-store's `__init__` as imports plus `__all__` and got no warning there, so
  maybe the warn is only for subpackages, but the skill text does not say.
- pkg-doctor's scaffold test (`assert documents.__doc__`) and docs stub had to be deleted and
  rewritten; fine, the skill says so, but a placeholder test that passes invites leaving it.
- Disk: AGENTS.md prefers 15 GiB free and the drive was at 14 GiB before I started. Nothing in
  work-loop says whether a run that grows the store under the floor is a stop-list item or a
  "decide and record". I ran only a small sample and wrote the full run as the next step.

## Wrong or out of date

- football-scans AGENTS.md said document assembly "gets its own package when its first code
  lands"; it did today, so I updated the paragraph and the package table.

## Suggested polish

- code-organization: one sentence on the relation between `import-boundary` (use the package's
  public `__init__`) and the `re-exports` warning (top-level `__init__` as a public surface is
  fine; subpackage re-export shims are not), if that is the intent.
- work-loop stop list: say how to treat repo-local resource floors (disk free) — likely "decide,
  keep the run small, record", which is what I did.
