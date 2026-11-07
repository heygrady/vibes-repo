---
repo: football-scans
skills: [test-doctor, test-tiers]
agent: Sonnet 5.5 (default), working agent
date: 2026-11-06
---

test-doctor on tools/keyed-collect (fourth of the package-docs series): 16 tests in one flat file -> 46 fast, 0 slow, 0.2 s.

## Helped

- "Mirror src/" gave the split at once (one 310-line file -> six test files plus conftest) and the same shape for docs.
- The reachable-through-the-public-surface check worked: I drove gap tests through `main([...])` (the CLI is the tool's public surface), which also covered exit codes (save 0/1/2) that no test had.
- Rules-list docs suited a tool: the run doc is a step table (what you do, what the tool writes).

## Friction

- The skill assumes a library. For a tool the public surface is the CLI plus modules; it does not say that driving `main()` counts as "through the surface", nor that a run-level doc (`docs/run.md`) belongs beside the per-module docs. I added both.
- Nothing here needs a slow tier, but the skill is silent on boundaries that must never run in tests (network, browser, in-page JS). I stubbed `pdftotext` and checked JS only for shape; a line saying "stub or skip, and say so in the docs" would have saved deciding.
- Env-var roots (KEYED_ARCHIVE etc.) made the isolation trivial; the skill could name "roots overridable by env" as the pattern for tools that write to an archive.
- ruff rejects `# fmt: skip` after a long line (E501 shows on the comment); wrap the expression instead.

## Wrong or out of date

- Nothing in test-doctor. A README table row in keyed-collect is a 1.5k-character line (formatter output); not touched.

## Suggested polish

- test-doctor: add a "tools" paragraph: public surface is the CLI entry (`main(argv)`), add a run-level doc for the end-to-end flow, and boundaries (network, browser, downloads) are stubbed or env-redirected, never skipped silently.

## Addressed

- 2026-11-06: test-doctor gained a "Tools and apps" paragraph: drive `main(argv)`, a run-level `docs/run.md`, and boundaries (network, browser, downloads, remote hosts) stubbed or redirected, said in the doc.
