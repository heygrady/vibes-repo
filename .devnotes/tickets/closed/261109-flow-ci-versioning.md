---
title: "Merge and release in code: CI versions on main, a version PR, one local command lands it all"
status: closed
track: workflow
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** a leftover ceremony step (bad policy). The release ceremony is an agent
babysitting `gh` calls, and it versions on the feature branch, which none of the owner's other
repos do. The owner's model is tone-studio's `.claude/skills/release-workflow`
(`merge-and-release.js`), done as code with a clean finish:

1. Normal PR workflow for development.
2. When the PR is ready, `gh` merges it (after its CI is green).
3. CI on `main` opens a version PR (the changesets pattern).
4. `gh` merges the version PR (deterministic bumps: no CI needed or run on it).
5. Branch finishing: up-to-date `main`, branches cleaned up.

Owner (2026-11-09): "the exact same as a local agent babysitting the ceremony but all of it in
code instead", stopping only on errors that need intervention.

Changesets stay where they are: the post-commit hook (`vibes-hooks`, `publish.changesetPass`)
writes them from each conventional commit on the branch, so they ride the feature PR and are
reviewable there; CI only consumes them.

Settled 2026-11-09: no required status check on `main` (a CI-opened PR's checks never run, so a
required check would block the version PR; blog #66/#64 and tone-studio #76/#74 merged with 0
checks), no GitHub auto-merge, no App or extra token: `GITHUB_TOKEN` opens the version PR and the
owner's `gh` login merges it, and that merge (a user push) triggers the publish. Settings applied
on the owner's word: required check removed from ruleset 26811732, `allow_auto_merge` off,
"Allow GitHub Actions to create and approve pull requests" on; `delete_branch_on_merge` on and
merge commits only kept.

## Done when

- [x] Bypass question answered (no bypass needed in this design) and settings applied.
- [x] CI release workflow on `main`: runs `vibes-publish version` when changesets are pending and
      opens or updates one version PR (`GITHUB_TOKEN`, `pull-requests: write`); when the version
      PR merges, the publish job tags `<folder>@<version>` and publishes. Concurrency and the
      no-op case (nothing pending) handled.
- [x] One local command (working name `yarn vibes-flow release`; the ceremony calls it): wait for
      the feature PR's CI, merge it with `gh`, watch the release workflow, merge the version PR,
      watch publish, then finish (pull `main`, delete local and remote branches, prune, done line).
      Resumable from any step (on a rerun, from `main`), check-box progress, hands back only on
      red CI, a conflict, a failed workflow or a timeout.
- [x] Remove what this replaces: versioning on the branch in the ceremony, the auto-merge `arm`
      step and `armed` state (flow 0.9.0); keep `src/features/finish/land.ts` for the finish.
      `vibes-publish release` stops merging its own PR.
- [x] repo-doctor: `gh protect` no longer adds a required check, and the `required checks` row
      warns when one is present in GitHub mode; drop the `auto-merge` row; add a row for "Actions
      may create PRs". Until then, do not run `gh protect --apply` (it would re-add the check).
- [x] Skills say it once: publish, work-loop `references/github-mode.md`, gh-repo (Settings by
      mode, the required-check rule back to "none", with the reason).
- [x] vibes-repo's next release runs end to end through the command with no hand steps.
- [x] `land` (and the ceremony) refuse a draft PR outright, saying so, before any wait or merge:
      a draft branch is never to merge (owner, 2026-11-09, about stock-vibes' `chore/vibes-adoption`).
      GitHub refuses a draft merge anyway; this makes it our rule, not theirs.
- [x] Customers in GitHub mode (stock-vibes) get a pointer.

## Log

- 2026-11-09: filed from the owner's question ("can versioning happen in CI like the others?").
- 2026-11-09: bypass check: `GITHUB_TOKEN` cannot be a ruleset bypass actor and its pushes start
  no workflow, so CI pushing to `main` would need an App or token. Moot: the owner rejected the App
  and chose the version-PR design above.
- 2026-11-09: rewritten around the owner's five steps (tone-studio's flow in code); supersedes
  261109-flow-auto-merge (closed). Settings applied as above; the ruleset before the change is
  saved in the session scratchpad (`ruleset-26811732-before.json`).
- 2026-11-09: boxes 2-5 built on feat/merge-and-release. **CI:** `vibes-publish ci` (publish
  `src/ci.ts`, pure `decideCi` in `src/ci-facts.ts`, `docs/ci.md`) run by
  `.github/workflows/release.yml` (renamed from publish.yml; push to main and `workflow_dispatch`,
  `concurrency` not cancelled): untagged versions (a merged version PR) are tagged on their
  version commits, published (`yarn build`, `release:destinations`), then the tags pushed (after
  publishing, so a failed publish retries on a rerun); pending changesets rewrite
  `chore/version-packages` from main with `version` (new `tag: false`), force-push, and
  `gh pr create`/`edit`; nothing pending closes an open one. Tags are made on main after the
  merge, not carried by the version PR (CI rewrites that branch; merge commits keep the version
  commits' hashes). The old tag-push trigger is gone (GITHUB_TOKEN tag pushes start no workflow).
  **Local:** `vibes-flow land` (`src/features/land/`; name: it lands the PR, distinct from
  `vibes-publish release` and the ceremony's own release step), steps ci, merge, release,
  version PR, publish, finish (reusing `finish/land.ts`), record `.git/vibes-flow-land.json`;
  finds `chore/version-packages` or `changeset-release/main`. The GitHub-mode ceremony is
  announce, clean, pin, gate, pr, land, next (no version step, no checkpoint); outside GitHub mode
  it is unchanged. `finish` is `land` in GitHub mode. **Removed:** `auto-merge.ts`, the `arm` step,
  `armed` refusal and record `merge`/`why`, `autoMerge` on PR facts, `branch`'s armed carry-on,
  `vibes.json` `publish.autoMerge`; `vibes-publish release` stops merging its PR. New refusal
  `workflow-failed`. **repo-doctor:** `gh protect` has no required checks (`workflows.ts` deleted)
  and removes one it finds; `required checks` warns on any in GitHub mode or with
  `changesets/action`; `auto-merge` row dropped; `actions PRs` row with the PUT fix. Skills:
  publish (+ contract), work-loop (+ github-mode), gh-repo, repo-create adopting, toolchain
  vibes-config. `yarn check`, `yarn test` green. Not run: the workflow itself (it runs once this
  merges; the coordinator's box 6).
- 2026-11-09: follow-up from the coordinator: `land`'s release and publish steps now wait for
  the `release.yml` run on the merge SHA itself (`gh run list --workflow release.yml --commit`),
  not every run registered; it must appear within 3 minutes or the landing hands back saying the
  workflow never started. A run cancelled by the concurrency group counts as superseded when a
  newer `release.yml` run on main succeeded (that run saw main with the commit in it), pending
  while one runs, red otherwise. `releaseVerdict` in flow's `land/steps.ts` replaces
  `runsVerdict`, tested as a table; two landing tests added (never started, superseded).
- 2026-11-09: first run end to end: `vibes-flow ceremony` opened PR #43, `land` merged it, release.yml opened version PR #44 (chore/version-packages), `land` merged it, the release run tagged and published (flow 0.10.0, publish 0.9.0, repo-doctor 0.11.0, vibes-config 0.6.0, pkg-doctor 0.16.2, git-hooks 0.6.6, skills 0.7.4; tags on origin, flow and publish verified on GitHub Packages), then finished on an up-to-date main with the branch deleted locally and on origin. No hand steps.
- 2026-11-09 (fix/repo-doctor-bin): draft box done. `gh pr view` now asks for `isDraft`; a new
  refusal `draft` ("PR #n is a draft; drafts never merge"; fix: `gh pr ready <n>`) is raised by
  `land` on its first read of the PR (before the CI wait, and again on a resume before the
  merge), on a draft version PR, by `waitForChecks` at its first look (the ceremony outside
  GitHub mode), and listed by `blockers`/`status`. Tests: land (fresh and resumed), the ceremony
  in GitHub mode with a reused draft, the CI wait. Same branch: repo-doctor's empty published
  bin fixed (log, field notes).
- 2026-11-09: stock-vibes brought up to date on its draft branch `chore/vibes-adoption` (PR #77 stays a draft, never merged): release.yml and ADR 0017, tools at latest including repo-doctor 0.11.1 and flow 0.10.1. Its GitHub settings already fit.
