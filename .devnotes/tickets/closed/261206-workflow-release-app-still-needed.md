---
title: "Is the release GitHub App still needed without a version PR?"
status: closed
track: workflow
created: 2026-12-06
updated: 2026-12-06
---

Follow-up to [the lean CI ticket](261206-workflow-lean-ci-one-release.md). Without a version PR
the release App's token only pushes tags and makes GitHub Releases. `GITHUB_TOKEN` with
`contents: write` may do that. Dropping the App removes a secret per repo.

Still keyed on the App: repo-doctor's `wantedChecks`
(`packages/repo-doctor/src/gh/checks.ts`) and `gh protect` (the required check, and "allow
Actions to create PRs"). Revisit those if the App goes.

Check first: does a tag pushed by `GITHUB_TOKEN` skip any workflow we rely on (it will not start
other workflows), and do the `main` rulesets let it push tags?

## Done when

- [x] An answer: `GITHUB_TOKEN` suffices (ADR 0004, Consequences, decided 2026-12-06).
- [x] If dropped: `wantedChecks`, `gh protect`, the `ci-workflow` rule (`app-token` inverted), the
      publish and gh-repo docs are updated; vibes-repo's `release.yml` is on `GITHUB_TOKEN`
      (PR feat/impacted-tests). Each customer moves at its upgrade round (the rule flags it); the
      owner deletes `RELEASE_APP_ID`, `RELEASE_APP_KEY` and the App after that.

## Log

- 2026-12-06: filed from the lean CI work.
- 2026-12-06: Owner to decide: drop the release App for `GITHUB_TOKEN` (a credentials change in every customer repo), or keep it.
- 2026-12-06: Decided (owner: "If that's the better setup. That's fine."). Checked: vibes-repo's
  one ruleset targets `main` only, no bypass actors, no tag rules; no workflow on tags or
  `release` events. release.yml moved to GITHUB_TOKEN (contents, packages, pull-requests write);
  repo-doctor no longer keys GitHub mode's required check on the App. Proof: this PR's release run.
