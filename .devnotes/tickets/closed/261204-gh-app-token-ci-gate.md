---
title: "CI: a GitHub App token for the version PR, so main requires the check server-side"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan item 7 of [08-git-practices](../../projects/08-git-practices/README.md)
([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)). Parent:
[261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Fifth in the new order (owner: unchanged):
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

- [x] `chore/version-packages` triggers `ci.yml` and shows no startup failure.
- [x] The `main` ruleset requires `check-test` in all three repos.
- [x] `vibes-flow land` merges both the feature PR and the version PR cleanly.
- [x] [261121-version-pr-ci-startup-failure](261121-version-pr-ci-startup-failure.md) closed or
      folded in (folded in 2026-12-04; close it with this one).

## Log

- 2026-12-04: filed from plan item 7; owner said yes, ready after the GitHub Releases ticket.
- 2026-12-04: owner: unchanged; after local-only mode in the new order.
- 2026-12-04: [261121-version-pr-ci-startup-failure](261121-version-pr-ci-startup-failure.md) folded into the burndown beside this one (same root cause, linked both ways; closes with it).
- 2026-12-04: owner did plan step 1: App `heygrady-vibes-release` (contents, pull requests r/w)
  installed on vibes-repo, vibes-model, vibes-package, stock-vibes; each has variable
  `RELEASE_APP_ID` and secret `RELEASE_APP_KEY`.
- 2026-12-04: vibes-repo pass on `ci/release-app-token` (proven locally, not yet on GitHub):
  `release.yml` mints the token (`actions/create-github-app-token@v3`, `app-id`/`private-key`,
  contents and pull-requests write) for checkout's `token` (the version-branch and tag pushes) and
  `vibes-publish ci`'s `GH_TOKEN` (pr list/create/edit/close, releases); `GITHUB_TOKEN` keeps
  `YARN_NPM_AUTH_TOKEN` with only `contents: read`, `packages: write`. `repo-doctor gh protect`
  requires `check-test` (not strict) when the working folder's workflows earn it
  (`src/gh/checks.ts` `wantedChecks`: a `check-test` job on PRs, and an App token step where a
  version PR comes), else none with the reason; the `required checks` doctor row follows it.
  `vibes-flow land` now waits for the version PR's checks (read by number) before merging it:
  red is `red-ci`, pending times out `ci-timeout`, nothing merged. The `ci-workflow` rule gains
  key `app-token` for a `release.yml` running `vibes-publish ci` without the token (flags the old
  file, quiet on the new). gh-repo skill: The release App section; publish, work-loop and
  repo-doctor docs and `ci.yml`'s comment corrected. Gates: fmt, check, test green.
  261121's run annotations: none readable (run 47455914083, actor github-actions[bot], 0 jobs,
  check suite with no check runs), consistent with a `GITHUB_TOKEN`-caused run refused at start.
  Left for the first real release: the version PR runs `ci.yml` green; then `gh protect --apply`
  in each repo; consumer pass for vibes-model, vibes-package, stock-vibes.
- 2026-12-04: proven: vibes-repo version PR #173 opened by app/heygrady-vibes-release, `check-test` SUCCESS, and `land` merged it after "checks green" (PR #172). Owner applied `repo-doctor gh protect --apply` in vibes-repo, vibes-model, vibes-package and stock-vibes: each "requiring check-test". The three consumers took the token step (vibes-model #87, vibes-package #11, stock-vibes #144, its job renamed `check-test`); their first version PR is still to come. Closed.
- 2026-12-04: follow-up: `repo-doctor gh secrets` reported `RELEASE_APP_KEY` as not in the Keychain (exit 1); a multi-line PEM is set with `gh secret set < key.pem` by design. `FILE_SECRETS` in `src/gh/keychain.ts` now exempts it (reports "set from a file", with the repo-has-it answer; never read or applied), with a test. The `RELEASE_APP_ID` variable check was not added: the doctor has no variable-listing path yet, so it is more than a few lines.
