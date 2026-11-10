---
title: "GitHub auto-merge ends the release ceremony: no local wait, no local --merge"
status: open
track: workflow
created: 2026-11-09
updated: 2026-11-09
---

**Diagnosis:** a leftover ceremony step (bad policy, now that its reason is gone). The ceremony
versions in the feature branch (no version PR), waits for CI locally, then stops for the main
session to run `--merge`, because in auto mode a delegate cannot inherit the owner's approval.
The gh-repo rule "no required status checks" existed because a changesets version PR's CI never
runs; vibes-repo has no version PRs, so a required check is safe again.

Compared (2026-11-09): blog and hexagonoids use `changesets/action` (a Version Packages PR to
merge); neat-js uses beachball (versions and pushes to `main` from CI, which our "main by PR
only" ruleset forbids without a bypass actor). Chosen: keep versioning in the branch, let GitHub
merge on green. Owner (2026-11-09): "seems smart and removes some ceremony".

## Done when

- [x] `vibes-flow ceremony` ends by arming auto-merge (`gh pr merge --auto --merge`) after the
      push; its local CI wait and the `--merge` checkpoint go (or stay only for a repo without
      auto-merge, declared); progress shows "armed"; `finish` / `status` / `branch` read the
      merged state and do the local pull and clean-up; tests.
- [x] `repo-doctor gh protect` adds the repo's CI check as a required status check to "main by
      PR only", and the gh doctor checks `allow_auto_merge` and `delete_branch_on_merge`; tests.
- [x] gh-repo (Settings by mode, the required-check rule and its reason), work-loop
      `references/github-mode.md` and the publish skill say it once.
- [ ] vibes-repo's settings applied (owner's go-ahead, 2026-11-09): auto-merge on,
      delete-on-merge on, the ruleset updated; then the next ceremony runs end to end without
      `--merge`.
- [ ] Customers in GitHub mode (stock-vibes) get a pointer.

## Log

- 2026-11-09: filed from the owner's question ("I think it can be fully automated").
- 2026-11-09: boxes 1-3 built on feat/auto-merge. flow: after `pr` the ceremony arms auto-merge
  (`gh pr merge <n> --auto --merge`, step `arm`) and stops; a rerun, `finish` or `branch` lands
  once GitHub has merged (new `src/features/finish/land.ts`: pull, `branch -d`, prune, done line),
  then release and `--next`. It arms only when `main` requires a status check (read from
  `gh api repos/{owner}/{repo}/rules/branches/main`: without one GitHub would merge a clean PR before
  CI); opt-out `vibes.json` `publish.autoMerge: false` (schema, type); `gh` refusing falls back to
  the CI wait and `--merge` checkpoint, saying why. Record keeps `merge: auto|manual` and `why`;
  `status` shows `auto-merge armed`, `merged at <sha>`, `failing: <url>`; new refusal `armed`;
  auto-merge turned off on GitHub is armed again on a rerun unless a hold is open. Also fixed:
  `reusedBranch` now compares HEAD with the merged PR's head (an unfetched `origin/main` made a
  just-merged branch look reused). repo-doctor: `gh protect` requires the CI jobs that run on
  `pull_request` (new `src/gh/workflows.ts`) in GitHub-mode repos without a version PR; doctor rows
  `auto-merge` and `delete on merge` with PATCH fixes; `required checks` flipped (missing warns
  there; present still warns where `changesets/action` runs). Skills: gh-repo, work-loop SKILL and
  `references/github-mode.md`, publish SKILL and `references/contract.md`, repo-create
  `references/adopting.md`, toolchain `references/vibes-config.md`. vibes-repo dry run: ruleset
  26811732 would gain `required_status_checks` [check-test]; doctor wants `allow_auto_merge`,
  `delete_branch_on_merge` and merge-commits-only. `yarn check`, `yarn test` green. Box 4 is the
  coordinator's (settings after the release).
