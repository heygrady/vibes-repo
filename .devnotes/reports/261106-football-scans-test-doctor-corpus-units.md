---
repo: football-scans
skills: [test-doctor]
agent: Sonnet 5.5 (low), working agent
date: 2026-11-06
---

test-doctor pass on packages/corpus-units (second of the docs/ series): 3 modules, 1 flat test file, 11 tests.

## Helped

- The "mirror src/" rule gave a clear job: split one catch-all test file into test_units, test_text,
  test_splitter and move shared stand-in splitters to conftest.
- "No behavior drift" plus the shared-with-tecmo brief made the docs lead with the exact id formula.
- The gaps step found real holes: header ids ignoring row, HTML table spans, open_start.

## Friction

- Did the new guidance on docs size help? Not applicable here: the package is big for one doc (units.py is
  ~480 lines, many rules). A 20-30 line cap would not fit; I wrote ~70 lines for units.md.
- Splitter needs a real model: no guidance on whether to add a slow-tier test or just document that
  cuts are untested. I tested only the pin refusal and documented the rest.
- Several tests mixed many goals (the run-in tests overlapped heavily); the skill says merge but not how
  aggressively to split a multi-goal test. I trimmed duplicate asserts and renamed.
- Tests reach into non-exported helpers (carve, runs, table_rows, units_of); "test through the surface"
  conflicts with how the package is built. I left them; they are the spec for those rules.

## Wrong or out of date

- Nothing wrong. Docs size guidance (20-30 lines) is for tiny packages; say it scales with rules.

## Suggested polish

- Add: docs size scales with rules, not modules; a shared-contract package (ids, formats) should put
  the exact formula first.
- Add: for a function that needs a real model, either mark a slow test or document it as untested.
- Clarify "surface": helpers named in docs as rules count as surface.

## Addressed

- 2026-11-06: test-doctor: doc length follows the rules, contracts (id formula) first; real-model behavior gets a slow-tier test that skips when absent before falling back to "documented as untested". The Stanza cuts are noted on the package-docs ticket as a slow-test candidate.
