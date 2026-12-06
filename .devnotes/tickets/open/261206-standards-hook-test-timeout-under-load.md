---
title: "A git-hooks test times out when the machine is busy"
status: open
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

Related: [the lean CI ticket](261206-workflow-lean-ci-one-release.md) (ceremonies run suites).

## Done when

- [ ] The slow test is named and the cause found (spawned process, real git, or the limit).
- [ ] It passes when run beside another full test suite.

## Log

- 2026-12-06: filed; seen once, passed on retry.
