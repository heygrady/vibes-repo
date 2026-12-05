---
title: "publish: version from git history alone; drop the changesets compatibility layer"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan item 5 of [08-git-practices](../../projects/08-git-practices/README.md) (and the cache fix
of item 1), widened. Parent: [261204-workflow-git-practices](../closed/261204-workflow-git-practices.md).

Owner, 2026-12-04, on whether to stop using changesets for a custom tool that borrows its
workflow: "Sure, file those tickets." Decided: vibes-publish is its own release engine that
borrows the changesets file format, not a changesets integration or fork.

## Why

No repo uses the changesets tool: none of vibes-repo, vibes-model, vibes-package or stock-vibes
installs `@changesets/cli` or `changesets/action`; every release workflow runs
`yarn vibes-publish ci`. `planVersions` recomputes each package's bump from git
(`publish/src/version.ts`), so the kept `.changeset/<folder>.md` files are never read for it.
What is left is compatibility with a tool nobody runs:

- the post-commit `changesetPass` commits, `chore(<folder>): update changeset` (~30-50% of
  feature-branch commits in vibes-package and vibes-model, per the plan), which also change the
  pre-commit `treeKey` and re-run the gate on every group of a `vibes-flow commit --apply`;
- the `.changeset/python/` folder, there only so `changeset version` would not fail on a name
  with no `package.json`;
- `.changeset/config.json` as the opt-in, whose `fixed`, `linked`, `ignore` and pre mode
  vibes-publish never reads (silently ignored today).

## Plan

1. Remove `changesetPass` from post-commit (`git-hooks/src/hooks.ts`, `publish/src/hook.ts`);
   `vibes-publish changeset` goes too, or becomes an alias of `status`. This replaces the
   interim item 1 fix (excluding `.changeset/` from `treeKey`): not needed once nothing commits
   there per commit. The `--plan` then `--apply` double gate (item 1's other half) is
   [261204-flow-git-doc-drift](261204-flow-git-doc-drift.md).
2. Keep hand-written override files in the changesets format (frontmatter bump plus summary):
   going to 1.0.0, forcing a bump, release notes. One flat `.changeset/` folder for every
   language (the `python/` subfolder folds in; read it too for one release, for files in
   flight). Keep the folder name; its README says vibes-publish owns it, not the changesets CLI.
3. The opt-in moves to `vibes.json` `publish` (read `.changeset/config.json` as a fallback during
   migration, then `repo-doctor` drops it). Warn, not ignore, on a leftover config with `fixed`,
   `linked`, `ignore` or a `pre.json`.
4. Replace what the kept files showed, the pending bump in the PR diff: the plan
   (`vibes-publish status`) in the PR body or CI job summary, written by `vibes-flow` or CI.
   stock-vibes' PR template line "(changeset added?)" changes to match.
5. One strict Conventional Commits parser shared by publish, flow and the commit-msg hook (plan
   item 2): with history the only input, a misparsed commit silently loses its bump. Turn the
   commit-msg hook on with it: `commitMsg: true` the default in `git-hooks/src/config.ts`, and
   set in each repo's `vibes-hooks.json` (vibes-repo, vibes-model, vibes-package, stock-vibes).
6. Migration in each repo: delete the kept files and `.changeset/python/`, move the opt-in; the
   skills (`publish`, `commit-everything`, `work-loop` github-mode) and publish `docs/hook.md`,
   `docs/version.md`, `docs/policy.md` updated.

## Done when

- [x] A `feat(x): ...` commit makes one commit: no follow-up changeset commit.
- [x] A multi-group `vibes-flow commit --apply` runs the gate at most once (git-hooks test).
- [x] `vibes-publish status` and `vibes-publish ci` give the same versions and CHANGELOGs as
      before for TS and Python packages (test against the old kept-file fixtures).
- [x] Hand-written overrides still apply, from the one flat folder.
- [x] The opt-in is in `vibes.json`; a leftover changesets config with unsupported fields warns.
- [x] The pending plan shows on the PR.
- [x] `git commit -m "wip"` and `"feat:no-space"` are refused by `.githooks/commit-msg` in every
      repo; `Merge ...` and `Revert "..."` pass (unit tests for the edge cases).
- [x] vibes-repo, vibes-model, vibes-package and stock-vibes migrated; skills and docs updated.
      (tecmo is postponed: [its catch-up ticket](../../../../_fun/tecmo-super-bowl/.devnotes/tickets/open/261204-vibes-tooling-catch-up.md).)

## Log

- 2026-12-04: filed from a review of publish and repo-doctor links against the git plan; owner
  agreed to drop changesets compatibility. Follow-up:
  [261204-publish-language-adapters](../parked/261204-publish-language-adapters.md).
- 2026-12-04: added the commit-msg hook (`commitMsg: true`, default and per repo) to step 5 with
  a done-when line; the --plan/--apply double gate moved to
  [261204-flow-git-doc-drift](261204-flow-git-doc-drift.md). Second in the burndown.
- 2026-12-04: decision recorded as [ADR 0003](../../../docs/decisions/0003-versions-from-git-history.md);
  the docs and skills this ticket updates link it for the why.
- 2026-12-04: Takes the gate-cache item from 261204-flow-git-doc-drift (yellow there): `--plan`
  runs check and test in its own shell and never writes `.git/vibes-hooks/last.json`, so the first
  `--apply` commit's pre-commit runs them again. Options (a) flow runs the gates through
  git-hooks' `runGate`, (b) git-hooks exports `seedGateCache` and `--plan` runs its gates in the CI
  env and seeds it (recommended there), (c) an env var pre-commit honours on a matching treeKey,
  (d) leave it. Decide here, after the changeset commits stop changing the key.
- 2026-12-04: built in vibes-repo (consumers later). publish: `changesetPass`, kept files and
  `syncChangesets` gone; `vibes-publish changeset` is an alias of `status`; kept files left on
  branches in flight are told apart by their summary, skipped, and removed by the version commit;
  overrides read from one flat `.changeset/` (plus `python/` for now, with a warning); the opt-in
  is `vibes.json` `publish.strategy` (`none` off; `.changeset/config.json` a warned fallback;
  `fixed`/`linked`/`ignore`/`pre.json` warn); `status --markdown`; one parser in `commits.ts`
  (`messageProblems` strict for new messages; history still counted as before, loose old headers
  named by `status`, so no bump is lost). git-hooks: post-commit formats only, `commitMsg: true`
  by default, `recordGates`. flow: messages use the shared check; the ceremony PR body lists the
  pending versions. repo-doctor: `changesets` rule (the consumers' migration list). Parity:
  `packages/publish/tests/parity.test.ts`, golden files recorded from the old code; live
  `status` old vs new identical in vibes-repo, vibes-model, vibes-package, stock-vibes,
  vibes-repo-example (tecmo is `strategy: none`, now off by design). Gate cache: option (b),
  `--plan` runs check and test with `VIBES_ENV=ci` and seeds the hook cache through git-hooks'
  `recordGates` when its commands match the hook's gates within the time budget. Open: a CI
  job-summary step (`vibes-publish status --markdown >> $GITHUB_STEP_SUMMARY`, needs
  `fetch-depth: 0`) is a workflow change, left for the owner; consumers' migration is the next pass.
- 2026-12-04: closed, completed. Consumers migrated: vibes-model, vibes-package, vibes-repo-example and stock-vibes (PR #144 carried the shared commit check, scopes and subject case). tecmo is postponed by the owner, see its catch-up ticket in that repo.
