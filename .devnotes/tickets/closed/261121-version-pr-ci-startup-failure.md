---
title: "Version PR's CI run fails at startup (\"workflow file issue\")"
status: closed
track: workflow
created: 2026-11-21
updated: 2026-12-04
---

Track: workflow (GitHub mode; was "repo"). Filed 2026-11-21 by the football-scans lead.

The CI run that `pull_request` triggers on the bot's version PR (`chore/version-packages`) fails in
about 20 s with no jobs: "This run likely failed because of a workflow file issue". Seen on #71 and
#73 (run 44940512798). It blocks nothing: CI is not a required check, `land` waits only on the
feature PR, and main's CI and Release runs pass. But it leaves a red X on every version PR, and
ci.yml's own comment says the version PR "never runs it", which is no longer true.

Plan: read the run's annotations (`gh api repos/heygrady/vibes-repo/actions/runs/<id>`). Then
either make CI skip the bot's branch (`if: github.head_ref != 'chore/version-packages'`) or fix
the cause, and correct the ci.yml comment.

Done when version PRs show no failed CI run.

Parent: [261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Same root cause as
[261204-gh-app-token-ci-gate](261204-gh-app-token-ci-gate.md): the version PR is opened with
`GITHUB_TOKEN`, which never triggers a normal CI run. Fixed there with an App token; do the plan
above (read the run annotations) first, and close this one when that ticket lands.

## Log

- 2026-11-21: filed by the football-scans lead.
- 2026-12-04: folded into the git-practices burndown with the App token gate (owner, "Yes"); front matter added. Still open: `ci.yml` still says the version PR "never runs it" and `release.yml` still opens the PR with `GITHUB_TOKEN`.
- 2026-12-04: annotations read: none (run 47455914083 and the four before it on
  `chore/version-packages`: actor github-actions[bot], 0 jobs, an empty check suite). Fix is the
  App token in `release.yml` (261204-gh-app-token-ci-gate, branch `ci/release-app-token`); the
  `ci.yml` comment is corrected there. Close when the first App-opened version PR shows a green CI run.
- 2026-12-04: fixed by [261204-gh-app-token-ci-gate](261204-gh-app-token-ci-gate.md): the version PR is opened with the release App token, so CI runs on it (vibes-repo #173, check-test SUCCESS). Closed.
