---
title: "Is the release GitHub App still needed without a version PR?"
status: open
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

- [ ] An answer: `GITHUB_TOKEN` suffices, or the App stays and why.
- [ ] If dropped: `wantedChecks`, `gh protect`, the publish and gh-repo docs and each customer's
      secret are updated.

## Log

- 2026-12-06: filed from the lean CI work.
- 2026-12-06: Owner to decide: drop the release App for `GITHUB_TOKEN` (a credentials change in every customer repo), or keep it.
