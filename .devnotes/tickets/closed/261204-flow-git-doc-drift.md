---
title: "flow and docs: reconcile stale git docs and CLI seams; --apply stops re-running the gate after --plan"
status: closed
track: workflow
created: 2026-12-04
updated: 2026-12-04
---

Plan item 3, and the second half of item 1, of
[08-git-practices](../../projects/08-git-practices/README.md) ([the plan](../../projects/08-git-practices/reports/261204-git-plan.md)).
Parent: [261204-workflow-git-practices](../closed/261204-workflow-git-practices.md). Second in the burndown, after
[261204-flow-ceremony-lock](261204-flow-ceremony-lock.md).
The first half of item 1 (the `treeKey` cache bust) is
[261204-publish-history-only-versioning](261204-publish-history-only-versioning.md).

## Why

Every doc and code contradiction the review verified, so agents stop hitting false rules.

## Plan

Each is one edit; seam numbers are from the inventory report.

1. `vibes-package/AGENTS.md` lines 5-9, 40-41, 100-101, 144: still say no remote, no CI and `main`
   as the hot branch. It has `origin`, `ci.yml`, `release.yml`, `publish.prs: true` and pinned
   `@heygrady/*` tools. (This file lives in the vibes-package repo.)
2. `skills/gh-repo/SKILL.md` lines 171-173: drop the "requires the CI check" line for in-branch
   versioning, to match line 115 and `repo-doctor/docs/gh.md` lines 80-83 (no required checks
   unless the App-token ticket lands).
3. `packages/flow/docs/run.md` line 157: the done-commit subject is
   `docs(devnotes): mark the <branch> release ceremony done` (`done-commit.ts`), not the old
   uppercase form.
4. `skills/agents-doctor/references/template.md` lines 10-12: stop recommending
   `git push origin main --follow-tags` for backup-only repos (conflicts with `pre-push` and
   `hot-branch.md`).
5. `skills/work-loop/SKILL.md` line 183 (finish step: `git push --follow-tags`): `vibes-flow commit
   --apply` already pushes; say so. `references/github-mode.md` line 67 and
   `references/worktree.md` disagree: align them.
6. `packages/flow/src/commands/finish.ts`: add the `inLinkedWorktree` guard `ceremony.ts` has, so a
   linked worktree gets the message, not a raw `git switch main` failure (seam 4).
7. `packages/publish/src/commands/version.ts`: expose `--no-tag` (`applyVersions` already takes
   `options.tag`; seam 7).
8. Item 1, second half: `vibes-flow commit --apply` re-runs `yarn check` and `yarn test` right
   after `--plan` ran them on the same tree. Seed `.git/vibes-hooks/last.json` from `--plan`, or
   pass the gate skip only for the gate (not formatting) when the `treeKey` matches. Files:
   `git-hooks/src/hooks.ts`, `git-hooks/src/git.ts`, `flow/src/features/commit/plan.ts`.

## Done when

- [x] `yarn check` and `yarn test` pass in each repo touched.
- [x] Each listed seam is closed: inventory seams 1-4 and 7-10 (item 8 is the gate-cache item below).
- [x] `vibes-flow commit --apply` right after `--plan` on the same tree runs `yarn check` and
      `yarn test` zero times (a `git-hooks` test). Built under
      [261204-publish-history-only-versioning](261204-publish-history-only-versioning.md): `--plan` seeds the hook cache through `recordGates`.

## Log

- 2026-12-04: filed from plan items 3 and 1 (second half) as the first ticket of the burndown.
- 2026-12-04: Add: a commit pass pushed to a shared branch seconds after another session's
  ceremony merged its PR and deleted the branch; the commits (the burndown, 4a7663c and c4b2485)
  were stranded off main and re-applied on `docs/git-burndown`. `vibes-flow commit --apply` should
  refuse, or move to a fresh branch, when its branch's PR is already merged or the remote branch is
  gone. Also seen: a commit-everything agent committed with plain `git commit` and skipped the push.
- 2026-12-04: the stranded-commit log item above is closed by
  [261204-flow-ceremony-lock](261204-flow-ceremony-lock.md) (the lock and the push backstop,
  flow 0.12.0); nothing more is built for it. The plain-`git commit` agent is answered in the
  commit-everything skill (the rule now leads the `vibes-flow` section).
- 2026-12-04: done (sonnet). Docs fixed to match code: `flow/docs/run.md` done-commit subject,
  `gh-repo` (no required check), `agents-doctor` template (no `git push origin main`),
  `work-loop` step 8 (`--apply` already pushes; github-mode and worktree.md already agreed).
  commit-everything: step 7 reconciled with `--plan --wait`, a refused plan (`no message`) says
  write the message and rerun, the only-through-vibes-flow rule moved to the top. Code fixed to
  match the docs: `vibes-publish version --no-tag` (test first, `publish/tests/cli.test.ts`).
  `finish` linked-worktree guard: no code needed, `to-main.ts` already detaches in a linked
  worktree (the seam was filed before it); a regression test now pins it
  (`finish.test.ts`). Item 8 (gate cache) NOT built: seeding `last.json` from `--plan` would pass
  off a run made without `VIBES_ENV=ci` as the hook's (`git-hooks/src/gates.ts` sets it), and
  flow does not depend on git-hooks; a decision (options in the report to the owner). The
  vibes-package AGENTS.md item is done in that repo (branch `docs/agents-md-on-spec`).
- 2026-12-04: closed, completed: the gate-cache item was built in the history-only versioning ticket (option b), the rest here.
