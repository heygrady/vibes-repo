---
title: "CI: a GitHub App token for the version PR, so main requires the check server-side"
status: open
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan item 7 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](261204-workflow-git-practices.md). Fifth in the new order (owner: unchanged):
ready, and sequenced after
[261204-publish-github-releases](../closed/261204-publish-github-releases.md) (both edit `release.yml`).

Owner, 2026-12-04: "Ok. This is easy to set up if this is helpful and recommended" (item 7, yes).

Related: [261121-version-pr-ci-startup-failure](261121-version-pr-ci-startup-failure.md). That
ticket's red CI run on the version PR (a workflow-file startup failure on the bot's
`chore/version-packages`) comes from the same fact: the PR is opened with `GITHUB_TOKEN`, so
Actions does not run CI as a normal PR. An App token makes the version PR trigger `ci.yml`
properly. Read that ticket's run annotations first; fix or close it with this one.

## Why

`release.yml` opens `chore/version-packages` with `GITHUB_TOKEN`, which Actions never lets trigger
workflows. So `repo-doctor gh protect` removes `required_status_checks` from `main`, and the only
CI gate is client-side (`vibes-flow land` waits for CI). A human clicking Merge on GitHub has no
server-side gate.

## Plan

1. Mint a small personal GitHub App installed on `heygrady/*` (`contents: write`,
   `pull_requests: write`); store its id and key as repo secrets (keychain and `repo-doctor gh
   secrets`, per the gh-repo skill).
2. In `{vibes-repo,vibes-model,vibes-package}/.github/workflows/release.yml`, mint an
   installation token with `actions/create-github-app-token` and use it to open and update
   `chore/version-packages`.
3. `repo-doctor gh protect` (`packages/repo-doctor/src/gh/protect.ts`) requires `check-test` on
   `main`; `land-pr.ts` waits for `check-test` on the version PR before merging;
   `skills/gh-repo/SKILL.md` updated.

## Done when

- [ ] `chore/version-packages` triggers `ci.yml` and shows no startup failure.
- [ ] The `main` ruleset requires `check-test` in all three repos.
- [ ] `vibes-flow land` merges both the feature PR and the version PR cleanly.
- [ ] [261121-version-pr-ci-startup-failure](261121-version-pr-ci-startup-failure.md) closed or
      folded in.

## Log

- 2026-12-04: filed from plan item 7; owner said yes, ready after the GitHub Releases ticket.
- 2026-12-04: owner: unchanged; after local-only mode in the new order.
- 2026-12-04: [261121-version-pr-ci-startup-failure](261121-version-pr-ci-startup-failure.md) folded into the burndown beside this one (same root cause, linked both ways; closes with it).
