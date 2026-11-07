---
repo: football-scans
skills: [test-doctor, test-tiers]
agent: Sonnet 5.5 (low), working agent
date: 2026-11-06
---

test-doctor pass on packages/ocr-paddle (5th of the package-docs series): docs, tests, ticket.

## Helped

- "Contracts first" and "check reachability before gap tests" pointed me at the output layout and
  receipt shape (what tecmo reads) before the internals; the slow-tier rule gave a clean home for a
  real-data check without touching the model.
- Previous packages' docs/ gave the doc shape to copy.

## Friction

- The "Tools and apps" paragraph is for `tools/`/`apps/`, but ocr-paddle is a package with a CLI
  and long runs. I borrowed docs/runs.md anyway; the skill could say a package with a CLI follows it.
- Python tests cannot `from conftest import ...`: the repo's importlib mode hides it. Shared
  helpers must be fixtures; the skill's conftest line could say so.
- The slow-tier test found real drift at once: old receipts lack `flags`/`maxNewTokens`. Good,
  but nothing in the skill says to record such history in the doc (I did).
- Where the source says "Owner <date>" with no ticket, I could only cite the date. The brief asked
  for ticket links "where they exist"; fine, but the board has no place for those decisions.

## Wrong or out of date

- Nothing wrong. The brief's "never run the model" and test-doctor's "real model gets a slow test"
  pull apart for a package whose only behavior is the model; I took real published output as the
  slow tier and left a live-server smoke test out.

## Suggestions

1. Top: add to test-doctor that Python shared helpers go in fixtures (importlib mode), and that a
   package with a CLI gets docs/runs.md like a tool.
2. Decisions recorded only as source comments ("Owner 2026-11-04") should become tiny closed
   tickets or a decisions section the docs can link; settings.md now carries them.
3. Autoscaling (`Batch.tick`) is untested because it needs host memory and processes; a pure
   decision function split out of it would be testable. Left for the track.

## Addressed

- 2026-11-06: test-doctor: the tools paragraph covers any package with a CLI; Python shared helpers in conftest are fixtures (importlib mode).
