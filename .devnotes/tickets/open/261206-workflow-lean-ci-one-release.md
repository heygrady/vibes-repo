---
title: "Lean CI: one release run per ceremony, PR-only CI in the template and guide"
status: open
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

- [ ] A ceremony triggers one release run on main; documented in vibes-flow and the publish skill.
- [ ] `references/ci.md` and the template's workflows teach PR-only CI, light mode, the uv cache
      rule and the timeout.
- [ ] Customers (stock-vibes, vibes-model, others) moved to it, or tickets filed in each.
