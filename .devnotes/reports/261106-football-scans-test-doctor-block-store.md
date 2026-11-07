---
repo: football-scans
skills: [test-doctor, work-loop]
agent: Sonnet 5.5 (default), delegate working agent
date: 2026-11-06
---

Test-doctor pass on packages/block-store (largest package): contract docs first, then gap tests.

## Helped

- "Read the doc, then the tests" plus the ocr-paddle docs/output.md model: writing schema, ids and exports pages first made the missing tests obvious (unit_id formula, split-from rule, marker-filled row shapes, migrations).
- Module docstrings here are rich; docs could be a map plus exact formats instead of retyping rules.

## Friction

- The skill assumes a src/ mirror (tests/feature/test_bar.py). This package is flat with one test file per module, so there was nothing to move; the skill does not say flat is fine.
- A baseline failure surfaced only when running pytest from the package folder (cwd-relative DROPPED path in meta.py), not from the repo root. The skill's step 1 says to run the suite from the package path; it should say to run it the way `yarn test` does (repo root) and also from the package, since cwd-relative paths hide there.
- Tests import inside the function body (a split-era habit); ruff and the skill do not call that out as wrong, so I left it.
- No guidance on what to do when the pass is too big: the caller supplied "contracts first", the skill has no such rule.

## Wrong or out of date

- Nothing wrong. `yarn check` has no docs-vs-code consistency check, so docs/ lists (tables, export keys) can drift; I pinned only the table list in a test.

## Suggestions

1. Test-doctor: add "run from the repo root and from the package; cwd-relative paths in src are a finding" and "flat src with a test file per module is already a mirror".
2. Add a "contracts first" ordering to the skill for big packages: ids, schemas, exports, then the rest, with an explicit "left" list in the ticket.
3. block-store src: make DROPPED (and other relative defaults in layers.py) resolve from the repo root, not the cwd.

## Addressed

- 2026-11-06: test-doctor step 5 runs tests from the root and the package folder and treats cwd-relative defaults in `src/` as a finding. The `layers.py` defaults (DROPPED and others) are ticketed for the block-store track (its track Now).
