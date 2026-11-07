---
repo: football-scans
skills: [test-doctor]
agent: Sonnet 5.5 (low), working agent
date: 2026-11-06
---

test-doctor pass on packages/corpus (first of the docs/ series): one src module, 2 tests.

## Helped

- The sort (keep / document / merge-drop / fix) and "read the doc the other way" gaps step were
  quick to apply on a tiny package.
- "Docs describe, tests check" caught a real mismatch: the README said `readSource(id)`; the code is `readSource(root, key)`.

## Friction

- No guidance on how big a docs/ file should be for a one-module package, or whether a package
  with one module wants `docs/<module>.md` or a single `docs/README`. I chose docs/sources.md mirroring src/sources.ts.
- Skill says "docs/ mirrors src/" but never says what to do for index.ts (re-export only): I skipped it.
- Step 1 timing is pointless for a 70 ms suite; "note count and time" could say "only if slow".
- A test that only asserts a constant (`DROPPED_SOURCES.has(...)`) is the "tests the language/data" case, but
  it is also the only test of a rule; I reshaped it to assert via `listSources` rather than drop it. The skill has
  no line for "test of configuration data".
- The existing test mixed two goals in one name ("sorted... without dropped"); the one-goal rule fixed that, fine.
- BSD sed on macOS: `sed -i` without '' broke my ticket-tick command. Not skill-related, but ticket-tick
  commands in the ticket could say use Edit.

## Wrong or out of date

- Skill's layout shows `docs/feature.md` and `docs/feature/bar.md`; fine, but the toolchain skill's Tests
  section is referenced and not needed here. No contradictions found.
- `yarn check` prints a docs warning per workspace lacking docs/ (pkg-doctor); useful, but not mentioned in the skill.

## Suggested polish

- Add to test-doctor: "Small package (1-3 modules): one docs file per module, 20-30 lines: rules, formats, why,
  where tests live. No doc for re-export entry files."
- Add a line: config-data tests (dropped lists, constants) are kept only when tied to a behavior; assert the behavior.
- Mention that pkg-doctor's `docs` warning is the done signal for a package.
- Add "when a test needs a fixture tree, build it in a temp dir (as corpus does); offer this as the pattern."

## Addressed

- 2026-11-06: test-doctor now says how much to write for a small package, no doc for re-export entry files, check the README against the code, time only when the suite is slow, config-data tests become behavior tests, fixture trees in a temp dir, and the pkg-doctor `docs` warning as the done signal. The sed note is not a skill issue (Edit is the tool for ticket ticks).
