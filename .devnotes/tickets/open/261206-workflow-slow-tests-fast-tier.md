---
title: "Cut slow tests from the fast tier: flow, publish, git-hooks, repo-doctor"
status: open
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

Owner (2026-12-06): "Let's fix these. I suspect there is an epidemic of tests that are doing real
work (expensive loop) or real integrations or real data that are excessive and off-policy and are
not quality tests that pass the barest of scrutiny as far as what a real engineer would
recommend."

A test-doctor pass (skills/test-doctor, `references/tiers.md`, "Slow is a smell") over the 100 tests
that took over 0.5 s (865 tests, ~186 s of summed test time, ~20 s wall on 14 cores). Folds in
[the hook test timeout under load](../closed/261206-standards-hook-test-timeout-under-load.md). The diagnosis
is a mix of a plain bug (one real 2 s sleep in a test, per-test fixture rebuilds, `node -e` gates)
and a fair cost: `packages/flow` drives git, a temp repo with a bare remote is a legitimate
fixture, and one landing is about 60 git processes. The fixtures were already templated
(`templated(...).warm()`), the gh stub is one shared script, and every poll and settle wait was
already set to zero except one.

## Done when

- [x] Real waits in tests are zero: `waitSettled` took a fixed 2 s pause (4 s in the test); it now
      takes `pauseSeconds`, default 2, tests pass 0.
- [x] Fixture repos built once and copied, where a test built its own: repo-doctor's link hosts
      and consumers (`hosts.ts`), the local-only repos in flow's `local.test.ts`
      (`templatedLocal`), the 25-commit history in publish's `parity.test.ts`.
- [x] The same end-to-end run asserted once, not once per assertion: see the log.
- [x] The git-hooks gates are `echo` and `sleep`, not a `node -e` boot each; the time-budget test
      stops a 0.2 s budget on `sleep 20` (was 1 s on a node timer).
- [x] Nothing moved to the slow tier: no test has a need the skill allows.
- [x] `yarn check` and `yarn test` green.
- [ ] Left for later (see the last log line): per-landing git count in `packages/flow/src`.

## Log

- 2026-12-06: filed. Merged or deleted, each with the behavior kept:
  - flow `done-commit.test.ts`: the `landPr` per-person-log test is gone; the ceremony per-person
    test asserts the same done line in the operator's file (and the announce).
  - flow `land.test.ts`: "release workflow never starts" and "failed workflow, then resumes" are
    one scenario (no run, then a failed run, then the rerun from main), the record asserted at each
    step.
  - flow `checkpoint.test.ts`: "goes through by default" is gone; `ceremony.test.ts`'s every-step
    run takes the default mode and asserts `checkpoint: false`.
  - flow `local.test.ts`: "goes through by default" folded into the declared-package test (default
    mode, `checkpoint: false`); `--through` stays asserted by the first.
  - flow `ceremony.test.ts`: the two version-step tests stop at the checkpoint instead of running
    on to the merge.
  - flow `worktree.test.ts`: the version-undo test is gone; `local.test.ts` asserts the same
    (head, tags, status restored) plus others' dirty files.
  - git-hooks `commit-msg.test.ts`: the scope "blocks through git" test is folded into the one
    through-git test, which drops two bad-message commits the pure tests already cover.
  - git-hooks: `vite.config.ts` `testTimeout` 5 s -> 15 s (a 114 ms test once took 9 s while other
    suites ran; the timeout is for a stalled machine, not a budget).
- 2026-12-06: not done: flow's per-landing cost is src (rev-parse, branch --show-current and
  fetch repeated across steps). A landing test is ~60 git processes, ~0.5 to 1 s alone, 2 s under
  load. Counting and de-duplicating git calls in `packages/flow/src` is its own change.
