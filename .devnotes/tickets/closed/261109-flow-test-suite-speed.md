---
title: "flow's tests: ~30 end-to-end git tests over 1 s, two near the 5 s timeout under load"
status: closed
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

- [x] Each end-to-end test checked against test-tiers: the logic it covers moves to a fast pure
      test where it can (decisions, plans, messages), and the git round trip stays in a few wiring
      tests (one per command), each well under the timeout under the full suite.
- [x] A shared fixture keeps repo setup cheap (one template repo copied per test, not built per
      test), if that is where the time goes; measure first.
- [x] Optional: the commit pass's plan step names any test over ~1 s, so a slow test is caught when
      written, not at the release gate.

## Log

- 2026-11-09: filed from the release gate failure (Opus measured: before 3254 ms alone / 6200 ms under load; after 2 + 621 ms).
- 2026-11-09: measured, then fixed (Opus). Where the time went: process spawns, each about 10-15 ms from a vitest worker and about 2-3x that with 14 workers spawning at once (the suite's sys time was above its user time). (1) Every `stubGh` wrote a new `gh` script, and macOS checks a new executable on its first run: 100-200 ms each, serialized across workers. (2) Every `tempRepo`/`branchWork` built its repo with about 10-20 git processes. (3) Multi-phase tests ran the whole ceremony two or three times. Fixes: one committed stub `tests/bin/gh` whose answers live in `$GH_STUB_DIR` (its merge is plumbing on the bare: merge-tree, commit-tree, update-ref; no clone or push); `templated()` builds `tempRepo`, `branchWork`, `withPending` and the new `checkpointed` / `released` fixtures once per file (`warm()` in `beforeAll`) and copies them per test; the record path is asked of git once per checkout (`resume.ts`, no behavior change); tests start at the phase they check (the `--merge` test from `checkpointed`, `--next` from `released`, the gate resume stops at the checkpoint, `refuses on main` switches to main instead of running a whole ceremony); finish's four refusals are separate cases. `--through` stays the one whole-ceremony test. No timeouts raised, parallelism unchanged. Before: suite 23-24 s, slowest flow tests 4.9 / 4.3 / 4.2 / 3.9 / 3.6 s, 20-22 flow tests over 1.5 s. After (quiet machine): suite 11-12 s, slowest flow test 1.2-1.3 s, none over 1.5 s. Not done: publish's tests use the same per-test gh stub pattern (release.test 2.1 s); the optional plan-step box.
- 2026-11-09: the owner's cut line ("likely bad tests that are testing that git works"), applied by Opus. Flow went from 112 tests to 105.
  - Dropped as "tests git", or re-proving a pure test through git:
    - finish: the refusals for pending CI, a conflict, no PR, an open hold, a dirty tree, unpushed commits and a hot link. `blockers` in pr.test.ts covers each of them as a pure test, and status.test.ts covers the counting. finish keeps one refusal (red CI) for the wiring.
    - commit: "commits a mode change". It re-proves `git add`.
  - Became pure tests of our own decision:
    - The push flags: `pushChoice` in plan.ts, a table test that replaces the test that pushed through git.
    - The PR body: `prBody` in the new pr-body.test.ts, instead of a whole ceremony run.
    - Red CI that names the check's URL, and the pending timeout: `waitForChecks` in pr.test.ts, instead of two ceremony runs.
  - Kept as contract tests, because our handling of git is the risk there:
    - commit's edge cases: renames named by both paths, case-only renames, delete-and-re-add, a deletion, symlinks, a new folder and a rename across folders, refusing mid-merge, paths a hook already committed, and no remote.
    - The dirty tree and the carried done line (dirty.test.ts).
    - Status counting dirty and unpushed against the bare repo.
    - `branch` cutting from origin/main when the local main is behind.
    - pin's tag choice against a real upstream.
  - Kept as one end-to-end wiring test per command:
    - ceremony: `--through` for the whole run, plus the checkpoint stop and `--merge` from the record.
    - finish: the merge.
    - commit: the opted-in push.
    - branch: the cut on main.
    - The CLI's `commit --apply --message`.
  - Measured on a quiet machine, two full runs: suite 11.0 / 11.3 s, slowest flow test 1.40 s, none over 1.5 s.
  - Earlier runs while macOS daemons held the load average at about 108 timed out across packages (publish too). That was the machine, not these tests.
- 2026-11-09: publish's tests got the same stub and template fix (Sonnet): slowest 2.1 s to 1.2-1.6 s, summed 30.6 s to 20-24 s, none dropped. Left: publish's `releaseFacts` decisions are still tested through git; making them pure needs a small src refactor (separate the facts gathering from the decision), a follow-up for this ticket's pattern.
- 2026-11-09: plan-step warning (Opus): `vibes-flow commit --plan` adds `slow`, each fast-tier test of a second or more, slowest first, and a stderr count; never red. The runners' own output: pytest `--durations` through `PYTEST_ADDOPTS`, vitest's `json` reporter through `VIBES_TEST_REPORT` (the root `vite.config.ts` wires it; an agent's minimal reporter prints no passing test). First real run named 13 tests at 1.0-1.5 s (publish, git-hooks, flow).
- 2026-11-09: publish's `releaseFacts` split (Sonnet): `releaseFacts` only gathers, `decideFacts(ReleaseInputs)` in `src/release-facts.ts` decides, pure; the gate, viaPr, registry, build, CI and apps decisions moved to `tests/release-facts.test.ts` (a table, no git, 28 cases). `release.test.ts` keeps one wiring test through git (3 releaseFacts tests down to 1). Publish suite 55 to 83 test cases (28 are table rows), file total 3.97 s to 4.36 s wall (noise; the new file is milliseconds, one git wiring test dropped two repos' worth of setup).
- 2026-11-09: Closed (completed).
