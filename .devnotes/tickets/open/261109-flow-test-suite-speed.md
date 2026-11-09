---
title: "flow's tests: ~30 end-to-end git tests over 1 s, two near the 5 s timeout under load"
status: open
track: workflow
created: 2026-11-09
updated: 2026-11-09
---

Diagnosis: a footgun in the test suite, against test-tiers' budget ("each test well under a
second"). The release gate on feat/repo-doctor-foundation timed out a 3.9 s test that passed alone
(fixed: the push reasons became a pure table). About 30 more flow tests each build real git repos
and run a command end to end (ceremony, finish, status, pr, pin, preflight, branch); under the
full suite they run about twice as slow, and `checkpoint.test.ts` (whole ceremony three times,
4.2 s) and `ceremony.test.ts` --skip-version (3.1 s) are next to time out. One unreproduced
failure was seen.

## Done when

- [ ] Each end-to-end test checked against test-tiers: the logic it covers moves to a fast pure
      test where it can (decisions, plans, messages), and the git round trip stays in a few wiring
      tests (one per command), each well under the timeout under the full suite.
- [ ] A shared fixture keeps repo setup cheap (one template repo copied per test, not built per
      test), if that is where the time goes; measure first.
- [ ] Optional: the commit pass's plan step names any test over ~1 s, so a slow test is caught when
      written, not at the release gate.

## Log

- 2026-11-09: filed from the release gate failure (Opus measured: before 3254 ms alone / 6200 ms under load; after 2 + 621 ms).
