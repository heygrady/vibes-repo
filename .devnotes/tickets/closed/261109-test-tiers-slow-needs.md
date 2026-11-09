---
title: "test-tiers: narrow the slow tier to contracts and wiring; evals, data checks and benchmarks are commands, not tests"
status: closed
track: standards
created: 2026-11-09
updated: 2026-11-09
---

Owner, 2026-11-09, reading test-tiers' three "real needs" for a slow test (real model, big data
that cannot be a fixture, full pipeline): "those examples of a slow test really feel tenuous as
legitimate reasons to maintain a slow test and feel more like reasons to delete it or re-write it
to not need real physical deep integrations and instead to follow common testing isolation
principles."

Verdict: mostly right. Common practice keeps a small slow tier for (a) a contract test against
the real dependency a stub stands in for (the ML libraries' own `@slow`: transformers, diffusers
load real weights and check shapes and labels, not accuracy) and (b) a few end-to-end wiring
tests. Big data is never a test's need: checking real data is a validation command, and model
quality is an eval. Both belong outside every test tier.

## Done when

- [x] test-tiers: the slow tier's needs are the contract test and the few wiring tests; a new
      "Not a test" section sends model quality to an eval, real-data checks to a validation
      command, speed to a benchmark (each a command, cli-feature skill); description, Absent
      data and the skip examples follow.
- [x] test-doctor: its slow-tier and big-data lines match.
- [x] Log line notes the behavior change; customers with slow tests (football-scans: 3 files,
      tecmo: 6 files plus conftest) get a note to re-sort them at their next test-doctor pass.

## Log

- 2026-11-09: filed from the owner's note; skill edit drafted in the working tree.
- 2026-11-09: customer notes filed: football-scans (261107-repo-slow-test-audit, 3 files) and tecmo-super-bowl (261108-tecmo-ci-slow-tier-tests, `SLOW_TIER_ONLY` and `collect_ignore`), each with a first-read sort into contract, eval, validation and stub-it; vibes-repo log line already in place. No customer tests changed.
- 2026-11-09: all done-when boxes ticked. Closed; board row removed.
