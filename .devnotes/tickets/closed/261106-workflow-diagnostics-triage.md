---
title: Triage the diagnostic reports; decide their value and retention
status: closed (completed)
track: workflow
created: 2026-11-06
updated: 2026-11-06
---

Owner (2026-11-06): "Have an agent triage the reports folder in vibes-repo and decide which should
be addressed as tickets and burn those tickets down. And decide if we still want those diagnostic
reports or if they are no longer finding useful stuff. Archive or delete the reports that are just
noise or are handled as tickets and have no further value, and update the policies to keep the
reports from getting out of hand." Earlier: "don't add ceremony where we write something no one
will ever care to read."

## Findings

25 reports, all 2026-11-06: 11 commit passes, 3 board upkeep, 6 test-doctor, 1 package-doctor, 4
working agents. 18 already had an `## Addressed` section; the 7 without were checked against the
current skills.

- **Signal:** working agents and skill-driven delegates on skills that were new that day.
  test-doctor got about ten changes from six passes (cwd-relative paths, the tools paragraph,
  reachability before gap tests, config-data tests, conftest under importlib, doc size);
  package-doctor and pkg-doctor got the exemption shape, the deep-import fix and the virtual-member
  hint; commit-everything got `-- <paths>` (another agent's staged files leaking into a commit),
  warnings-not-red and the changeset scope; one became a decided ticket (shared-package deps).
- **Noise:** commit and board passes. Eleven commit passes produced mostly "it just worked" plus
  the same three questions (where a cross-repo report goes, four times; are warnings red, three;
  effort in the trailer); three board passes said "none" or hit BSD `sed -i`.

## Decision

Keep diagnostics, narrowed. Written only when a skill got in the way, sent the agent wrong or was
missing something; no "it just worked" files. Working agents and skill-driven delegates write
them; commit and board passes put a surprise in their report back instead, and the working agent
carries a real one. Reports stay in `.devnotes/reports/` (one file each, so concurrent agents do
not collide), which holds only open reports: each is fixed, ticketed, folded into field notes or
closed with no change, then deleted (git history keeps it; no archive). An agent changing a skill
reads the reports naming it first; past about ten files, the next session here triages. Rejected:
a single rolling file (many agents writing one file at once), `.local/` (not shared across
repos, and invisible to the next skill editor), sampling (the "only when there is something to
say" filter already samples).

## Done when

- [x] Every report read and sorted; open findings fixed or ticketed.
- [x] Policy in `diagnostics.md`, work-loop (Delegate the ceremony, step 8), commit-everything
      step 9, board-upkeep, `.devnotes/README.md`, `AGENTS.md` Start here, and the
      `Diagnostics: on` lines in football-scans and text-geometry.
- [x] Done reports deleted; field-notes entry.

## Log

- 2026-11-06: fixed from the open reports: test-doctor (flat `src/` already mirrors, a too-big
  pass goes contracts first with a left list, factory fixtures), test-tiers (data that may be
  absent is slow tier), work-loop (a repo floor such as disk free is not a stop-list item; facts
  the delegate cannot see go in the brief; edit files with the editor tool, not `sed -i`),
  code-organization (`__init__` of imports plus `__all__` is right), publish (an untagged package
  counts every commit). Ticketed:
  [261106-standards-code-rules-init-message](../closed/261106-standards-code-rules-init-message.md).
  No change: unfilled onboarding placeholders (one-off), a commit pass committing half-made work
  (by design), Vite+ version on adoption (the template carries it), a ticket-close helper (not
  worth a tool yet), second-look skipping, rename letters in `git status`. All 25 reports deleted;
  none kept.
