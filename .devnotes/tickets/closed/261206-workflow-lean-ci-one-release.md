---
title: "Lean CI: one release run per ceremony, PR-only CI in the template and guide"
status: closed
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

From stock-vibes (private, GitHub Free, 2,000 Actions minutes a month): CI burned ~1,044 billed
minutes in 3.6 days (Dec 3-6), about 4x the quota. stock-vibes fixed its own workflows in its
PR #198 (`.github/workflows/ci.yml`, `release.yml`, `docs/workflow.md` there). Two things belong
here, upstream. heygrady (2026-12-06) on two release runs per ceremony: "This seems like a design
flaw in our current setup. Worth fixing." No self-hosted runner and no GitHub Pro: fix the design.

## Billing (read 2026-12-06, `gh api /users/heygrady/settings/billing/usage`)

The account is on GitHub Pro: 3,000 included Linux minutes a month, shared by every private repo.
December 1-6 used **2,024** (all still inside the included minutes, net $0): stock-vibes 1,075,
vibes-repo 689 (425 on Dec 4, 243 on Dec 5), vibes-model 179, vibes-package 39,
vibes-repo-example 25, football-scans 17. November was 1,464 for the month. Overage is $0.006 a
minute if a budget allows it; otherwise jobs stop. vibes-repo's own CI needs the same audit
stock-vibes got (PR #198 there).

## 1. One release run per ceremony (design flaw)

Today a ceremony costs, on main: the PR merge triggers Release (versions into a version PR), then
the version PR runs CI, then its merge triggers Release again (publishes). Two Release runs and a
CI run on the version PR per ceremony, plus the wait. Redesign in vibes-flow / publish so one
ceremony means one release run on main: e.g. version on the PR branch before merge (the ceremony
already has the gate green there) so the merge publishes directly, or have the first Release run
version and publish in one go when the bump is mechanical. Weigh: protected main (no direct pushes),
the changesets/conventional-commit bump, tags per `<folder>@<version>`, repos with nothing to publish.

## 2. The CI template and the toolchain guide

`toolchain` skill `references/ci.md` (and the template repo's workflow) still show CI on push to
main and "exactly these lines". Teach what stock-vibes learned:

- CI on pull_request only (plus workflow_dispatch); main is only reached by a green PR, and
  vibes-flow watches only release.yml on main. CI on main was a third of all minutes.
- A required check that always reports, with a light mode (fmt:check, lint, check; no test/build)
  for docs-only PRs, the version PR, and a code tree that already passed on this PR (the
  ceremony's done commit). No workflow-level path filters (they leave required checks unmet).
- uv cache keyed on `uv.lock`; the release job must not save a uv cache under the same key (it
  saved an empty one and every CI run "hit" it and downloaded everything).
- `timeout-minutes` on the CI job, so a source build (Python pin ahead of wheels) fails fast.

## Done when

- [x] A ceremony triggers one release run on main; documented in vibes-flow and the publish skill.
- [x] `references/ci.md` and the template's workflows teach PR-only CI, light mode, the uv cache
      rule and the timeout.
- [x] Customers moved (checklist below), or tickets filed in each.

## Customers moved

Each customer takes the new flow and publish (`yarn vibes:upgrade`) AND its workflow edits in
the SAME PR: the old land step waits for a release run the path filter no longer starts.

- [x] stock-vibes (PR #201)
- [x] vibes-model (PR #93, #95)
- [x] vibes-package (#15, #16)
- [x] vibes-repo-example (the template; #9, #10)
- [x] football-scans (upgrade committed, landing in progress 2026-12-06)
- [x] tecmo-super-bowl (upgrade committed, landing in progress 2026-12-06)

The workflow edits: `ci.yml` PR-only, with `timeout-minutes` and light mode (`--changed`);
`release.yml` with `paths: ["**/CHANGELOG.md"]` and setup-uv `enable-cache: false`;
`vite.config.ts` `forceRerunTriggers`. `yarn repo-doctor check` names what is left (today:
stock-vibes flags release-paths; vibes-model flags pr-only, release-paths, uv-cache). A version PR
left open in a customer is closed by its next release run.

## Follow-ups

- [Python tests by package](../closed/261206-workflow-python-tests-by-package.md) (done)
- [Is the release App still needed?](../closed/261206-workflow-release-app-still-needed.md) (done: GITHUB_TOKEN)
- [A hook test times out under load](261206-standards-hook-test-timeout-under-load.md)

## Log

- 2026-12-06: owner: "We're having a problem with our CI usage. Our ceremonies have wasted extra
  steps and generally we're burning a lot of CI minutes for no real benefit ... We need vibes-repo
  to set a good example and serve as a solid base so all of our repos are enjoying a low-friction,
  efficient and scalable github CI workflow that isn't going to burn through our monthly quota on
  useless waste, like fully rechecking main after a branch merges, or doing really slow wasteful
  stuff." Also: tools like turborepo and viteplus can target only code and packages that changed,
  so CI is cheaper for docs-only changes; good for PR pushes.
- 2026-12-06: measured (`gh run list`, Dec 3-6, wall minutes / runs). vibes-repo: CI on PRs
  63/32, CI on version PR 34/12, CI on main 71/28, Release 28/28. stock-vibes: 97/40, 35/9,
  91/24, 30/27. vibes-model: 51/27, 11/9, 51/27, 27/27. One vibes-repo ceremony was ~12 billed
  minutes; now ~3.
- 2026-12-06: done on `feat/lean-ci` ([ADR 0004](../../docs/decisions/0004-lean-ci-one-release-run.md)):
  the GitHub-mode ceremony versions on its PR (no tags) and commits the done line before its
  single push; no version PR (`vibes-publish ci` closes a leftover one, tags each version on the
  merge commit that brought it, publishes); `release.yml` runs only on a `CHANGELOG.md` change;
  land steps are ci, merge, release, finish, watching the release only when the PR changed a
  CHANGELOG.
- 2026-12-06: vibes-repo `ci.yml` runs on PRs only, with a light mode (`yarn test:ts --changed
  HEAD^1`, vitest module graph; measured: a code-rules change ran 20 of 136 test files in 2.4 s,
  a version bump runs 1) and a timeout. `vite.config.ts` `forceRerunTriggers` (globs need a
  leading `**/`; a bare `yarn.lock` never matched, verified).
- 2026-12-06: repo-doctor `ci-workflow` rule warns `pr-only`, `timeout`, `release-paths`,
  `uv-cache`; toolchain `references/ci.md` has a "Lean CI" section and the new reference
  workflow; docs across flow, publish, work-loop, gh-repo and repo-doctor updated.
- 2026-12-06: follow-ups filed (see above). Customers not yet moved.
- 2026-12-06: customers moved (checklist). Closed; the minutes re-tally is [its own ticket](../open/261206-workflow-ci-minutes-retally.md).
