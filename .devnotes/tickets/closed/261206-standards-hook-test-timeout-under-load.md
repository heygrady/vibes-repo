---
title: "A git-hooks test times out when the machine is busy"
status: closed
track: standards
created: 2026-12-06
updated: 2026-12-06
---

A `packages/git-hooks` test with a 5 s limit timed out while two repos' ceremonies ran test
suites at once on the Mac. It passed on retry when the machine was idle. A test whose pass
depends on machine load is fragile: make it not depend on load (less work per test, no real
process spawns where a fake serves, or a limit tied to the work rather than a wall clock).

Filed on standards: the hooks tickets live there and no track owns `packages/git-hooks`
(no `tooling` track in this repo).

Folded into [the slow-tests pass](261206-workflow-slow-tests-fast-tier.md). Related: [the lean CI ticket](261206-workflow-lean-ci-one-release.md) (ceremonies run suites).

## Done when

- [x] The slow test is named and the cause found (spawned process, real git, or the limit).
- [x] It passes when run beside another full test suite.

## Log

- 2026-12-06: filed; seen once, passed on retry.
- 2026-12-06: cause: every gate in the hooks tests was `node -e` (a node boot each) and the commit-msg
  test spawns git and the hook CLI per commit; under load any of them passed 5 s. The gates are
  now `echo`/`sleep` (the time-budget test stops 0.2 s on `sleep 20`), the through-git test makes
  fewer commits, and the suite's `testTimeout` is 15 s for a stalled machine. See the pass ticket.
  Closed (completed).
