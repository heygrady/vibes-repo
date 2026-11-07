---
repo: football-scans
skills: [test-doctor, test-tiers]
agent: Sonnet 5.5 (default), working agent
date: 2026-11-06
---

test-doctor on packages/keyed-sources (third of the package-docs series): 26 tests, all fast, flat in tests/.

## Helped

- "Contracts first" and "doc length follows the rules": records.md and templates.md are rule lists, not prose. Fast to write.
- The slow-tier rule gave a clear place for a real-data test (reads every collected source, skips when `.archive/keyed` is absent). It found the pattern for asserting invariants instead of content, which suits data we do not commit.
- "Tests mirror src/" showed at once that 11 template tests belonged in tests/templates/.

## Friction

- The skill has no guidance for tests that read many real files and are fast when warm (1 s) but 20 s cold on a USB drive. I marked it slow for the data dependency; the wording "over a second or two" does not cover "depends on data that may be absent".
- Fixtures: every test file re-wrote the same index.json/articles/ builder. The skill says shared fixtures go in conftest but not that a builder fixture (a factory) is the usual shape; I added `make_source`. Refactoring the older files to use it was out of scope, so duplication remains.
- A test file named for an input (test_ebsco.py) actually tested the SI 2005 template; "mirror src/" does not say what to do when a file's name and its subject disagree. I renamed to test_si2005.py and wrote a new test_ebsco.py for the provider.
- `sed -i` on macOS needs `-i ''`; I hit it twice. Not the skill's fault, but a note in toolchain would save a turn.
- My first gap test (a stand-alone sidebar with no story to join) asserted a note that the code cannot produce; reading the code first (link_standalone only links when a next record exists) fixed it. The "no story to belong to" branch in assign_ids looks unreachable.

## Wrong or out of date

- None in test-doctor. test-tiers says `yarn test:slow` runs the slow tier; I ran `uv run pytest -m slow` directly and did not check that the script exists.

## Suggested polish

- test-doctor step 4 (Gaps): add "before writing a gap test, confirm the branch is reachable through the public entry point; an unreachable branch is a finding, not a test".
- test-doctor, Fixtures: name the factory-fixture shape (`make_source(...)` returning a folder) as the default when several files build the same input on disk.
- test-tiers: add "a test that needs data that may be absent is slow-tier even if fast when the data is warm".

## Addressed

- 2026-11-06: test-doctor Gaps step: check a branch is reachable through the public surface before testing it; unreachable branches are flagged as dead code. The `assign_ids` "no story to belong to" note is logged on the package-docs ticket for the keyed-sources track.
