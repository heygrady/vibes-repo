---
repo: vibes-repo (also text-geometry, football-scans)
skills: [work-loop, toolchain, test-doctor, package-create, cli-feature]
agent: Opus 5.5 (default effort), working agent
date: 2026-11-07
---

Gave the four vibes-repo CLIs gunshi, wrote the cli-feature skill, added `pkg-doctor new
ts-cli|py-cli` and CLI examples in text-geometry.

## Friction

- AGENTS.md step 4 ("Sweep the diagnostic reports ... act on them before your own task") ran
  into another agent doing the same sweep in the same tree at the same minute (staged deletes of
  every report). Nothing says how to claim the sweep; I left it to them. A log line
  (`- SWEEP: reports, HH:MM`) as for repo jobs would make it visible.
- toolchain did not say how a workspace's own `bin` is run from the root; `yarn <bin>` failed for
  the first generated CLI. Applied: toolchain "Adding a workspace" now says to add it to the
  root's devDependencies as `workspace:*` (and `pkg-doctor new ts-cli` does it).
- test-doctor's CLI paragraph says "tests drive `main(argv)`" but nothing said how: capturing
  console output, and that a command setting `process.exitCode` in-process leaks into the test
  runner. Now in cli-feature (Tests, references/typescript.md); test-doctor links it.
- The date rolled over mid-task (log for 2026-11-06 or 2026-11-07?). The work-loop says "today's
  log"; I kept the day the task started. One line in devnotes.md would settle it.

## Suggested polish

- code-organization: one line that a CLI's `commands/` is a feature folder of route targets, one
  module per command (code-rules now exempts it from single-module-folder).
